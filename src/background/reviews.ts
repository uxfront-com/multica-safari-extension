import type {
	AreaRemark,
	PageView,
	Remark,
	SendState,
	Target,
	TextRemark,
} from "../shared/messages.js";
import { siteOf } from "./address.js";
import { describeFailure, Failure } from "./failure.js";
import { imageName, reviewMessage } from "./message.js";
import type { CallNative, NativeFailure } from "./native.js";
import type { Chat, Snapshot, Store, StoredPage, StoredSend } from "./store.js";

interface Dependencies {
	store: Store;
	callNative: CallNative;
	newId: () => string;
}

/** Multica looks a repeated submission up before it gives these, so it never accepted the first post. */
const NEVER_ACCEPTED = new Set([400, 409]);

/** The chat is archived or gone, so another try needs a new one. */
const CHAT_UNUSABLE = new Set([400, 404]);

const STOPPED_WHILE_SENDING =
	"The extension stopped before Multica answered, so the review may have arrived.";

/** The remarks of each page, and how they're sent. */
export function createReviews({ callNative, newId, store }: Dependencies) {
	/** The remarks of each send under way, by page address. */
	const sending = new Map<string, Array<string>>();
	const queues = new Map<string, Promise<unknown>>();

	/** Runs one change to a page at a time, since each one reads the page and then saves it. */
	function exclusive<T>(address: string, change: () => Promise<T>): Promise<T> {
		const previous = queues.get(address) ?? Promise.resolve();
		const next = previous.then(change, change);
		queues.set(address, next);
		const forget = () => {
			if (queues.get(address) === next) {
				queues.delete(address);
			}
		};
		next.then(forget, forget);
		return next;
	}

	function view(address: string, page: StoredPage): PageView {
		return { address, remarks: page.remarks, send: sendState(page.send, sending.get(address)) };
	}

	function change(address: string, update: (page: StoredPage) => Promise<StoredPage> | StoredPage) {
		return exclusive(address, async () => {
			const page = await update(await store.page(address));
			await store.savePage(address, page);
			return view(address, page);
		});
	}

	function assertUnlocked(address: string, page: StoredPage, id: string) {
		const state = sendState(page.send, sending.get(address));
		if ("lockedIds" in state && state.lockedIds.includes(id)) {
			throw new Failure(
				"remark_locked",
				"This remark is in a review that Multica hasn't confirmed yet, so it can't change.",
			);
		}
		if (!page.remarks.some((remark) => remark.id === id)) {
			throw new Failure("remark_not_found", "This remark was already deleted or sent.");
		}
	}

	/** Claims the page's next send, so a second click or a second tab can't start another. */
	function claim(address: string, target: Target | undefined) {
		return exclusive(address, async () => {
			if (sending.has(address)) {
				throw new Failure("already_sending", "This review is being sent.");
			}
			const page = await store.page(address);
			if (page.send.phase === "unconfirmed") {
				sending.set(address, page.send.snapshot.remarkIds);
				return { snapshot: page.send.snapshot };
			}
			if (!target) {
				throw new Failure("nothing_to_retry", "This review isn't waiting for an answer any more.");
			}
			if (page.remarks.length === 0) {
				throw new Failure("nothing_to_send", "There are no remarks to send on this page.");
			}
			await store.saveChoice(siteOf(address), target);
			sending.set(
				address,
				page.remarks.map((remark) => remark.id),
			);
			const chat = page.send.phase === "refused" ? page.send.chat : undefined;
			return {
				chat: chat && sameTarget(chat.target, target) ? chat : undefined,
				remarks: page.remarks,
				target,
			};
		});
	}

	/** Does every step before the post. A failure here means Multica never got the review. */
	async function prepare(
		address: string,
		target: Target,
		remarks: Array<Remark>,
		reusable: Chat | undefined,
	): Promise<{ snapshot: Snapshot } | { refused: StoredSend }> {
		let chat = reusable;
		const refused = (reason: string) => ({ refused: { chat, phase: "refused" as const, reason } });
		try {
			const { workspaceId } = target;
			const attachmentIds: Array<string> = [];
			for (const [index, remark] of remarks.entries()) {
				if (remark.kind !== "area") {
					continue;
				}
				const pngBase64 = await store.image(remark.id);
				if (pngBase64 === undefined) {
					return refused(
						`The screenshot of remark ${index + 1} is missing. Delete it and draw it again.`,
					);
				}
				const upload = await callNative("upload", {
					name: imageName(index + 1),
					pngBase64,
					workspaceId,
				});
				if (!upload.ok) {
					return refused(upload.message);
				}
				attachmentIds.push(upload.value.attachmentId);
			}
			if (!chat) {
				const title = `Review of ${address}`;
				const created = await callNative("createChat", { ...target, title });
				if (!created.ok) {
					return refused(created.message);
				}
				chat = { id: created.value.chatId, target, url: created.value.url };
			}
			const snapshot: Snapshot = {
				attachmentIds,
				chat,
				content: reviewMessage(address, remarks),
				remarkIds: remarks.map((remark) => remark.id),
				submissionId: newId(),
			};
			// Saved as unconfirmed before the post, so it's still true if the script stops during it.
			await change(address, (page) => ({
				...page,
				send: { phase: "unconfirmed", reason: STOPPED_WHILE_SENDING, snapshot },
			}));
			return { snapshot };
		} catch (error) {
			return refused(describeFailure(error).message);
		}
	}

	async function post(address: string, snapshot: Snapshot, isRepeat: boolean): Promise<void> {
		const { attachmentIds, chat, content, remarkIds, submissionId } = snapshot;
		const reply = await callNative("sendMessage", {
			attachmentIds,
			chatId: chat.id,
			content,
			submissionId,
			workspaceId: chat.target.workspaceId,
		});
		if (!reply.ok) {
			const send = failedSend(reply, snapshot, isRepeat);
			await change(address, (page) => ({ ...page, send }));
			return;
		}
		const lostImages = attachmentIds.filter((id) => !reply.value.attachmentIds.includes(id)).length;
		await change(address, (page) => ({
			remarks: page.remarks.filter((remark) => !remarkIds.includes(remark.id)),
			send: { lostImages, phase: "sent", url: chat.url },
		}));
		await store.removeImages(remarkIds);
	}

	return {
		addArea(
			address: string,
			{ area, comment, pngBase64 }: Omit<AreaRemark, "id" | "kind"> & { pngBase64: string },
		) {
			return change(address, async (page) => {
				const id = newId();
				await store.saveImage(id, pngBase64);
				return { ...page, remarks: [...page.remarks, { area, comment, id, kind: "area" }] };
			});
		},

		addText(address: string, { after, before, comment, quote }: Omit<TextRemark, "id" | "kind">) {
			return change(address, (page) => ({
				...page,
				remarks: [...page.remarks, { after, before, comment, id: newId(), kind: "text", quote }],
			}));
		},

		async deleteRemark(address: string, { id }: { id: string }) {
			const page = await change(address, (current) => {
				assertUnlocked(address, current, id);
				return { ...current, remarks: current.remarks.filter((remark) => remark.id !== id) };
			});
			await store.removeImages([id]);
			return page;
		},

		editRemark(address: string, { comment, id }: { comment: string; id: string }) {
			return change(address, (page) => {
				assertUnlocked(address, page, id);
				return {
					...page,
					remarks: page.remarks.map((remark) =>
						remark.id === id ? { ...remark, comment } : remark,
					),
				};
			});
		},

		async image({ id }: { id: string }): Promise<string> {
			const image = await store.image(id);
			if (image === undefined) {
				throw new Failure("image_not_found", "This screenshot is missing.");
			}
			return image;
		},

		async page(address: string): Promise<PageView> {
			return view(address, await store.page(address));
		},

		/** Without a target, it only sends an unconfirmed review again. */
		async send(address: string, target?: Target): Promise<PageView> {
			const claimed = await claim(address, target);
			try {
				if (claimed.snapshot) {
					await post(address, claimed.snapshot, true);
				} else {
					const prepared = await prepare(address, claimed.target, claimed.remarks, claimed.chat);
					if ("refused" in prepared) {
						await change(address, (page) => ({ ...page, send: prepared.refused }));
					} else {
						await post(address, prepared.snapshot, false);
					}
				}
			} finally {
				sending.delete(address);
			}
			return this.page(address);
		},

		startOver(address: string) {
			return change(address, (page) => {
				if (sending.has(address)) {
					throw new Failure("already_sending", "This review is being sent.");
				}
				return page.send.phase === "unconfirmed" ? { ...page, send: { phase: "idle" } } : page;
			});
		},
	};
}

function failedSend(reply: NativeFailure, snapshot: Snapshot, isRepeat: boolean): StoredSend {
	const { delivery, message: reason, status } = reply;
	const neverAccepted = isRepeat
		? status !== undefined && NEVER_ACCEPTED.has(status)
		: delivery === "refused";
	if (!neverAccepted) {
		return { phase: "unconfirmed", reason, snapshot };
	}
	const chat = status !== undefined && CHAT_UNUSABLE.has(status) ? undefined : snapshot.chat;
	return { chat, phase: "refused", reason };
}

/** The stored state as the interface sees it, with a send under way ahead of how the last one ended. */
function sendState(stored: StoredSend, sendingIds: Array<string> | undefined): SendState {
	if (sendingIds) {
		return { lockedIds: sendingIds, phase: "sending" };
	}
	switch (stored.phase) {
		case "refused":
			return { phase: "refused", reason: stored.reason };
		case "unconfirmed":
			return { lockedIds: stored.snapshot.remarkIds, phase: "unconfirmed", reason: stored.reason };
		case "idle":
		case "sent":
			return stored;
	}
}

function sameTarget(one: Target, other: Target): boolean {
	return (
		one.workspaceId === other.workspaceId &&
		one.projectId === other.projectId &&
		one.agentId === other.agentId
	);
}
