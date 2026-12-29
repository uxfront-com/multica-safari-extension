import type { Label, Remark, Requests, SendState, SiteView, Target } from "../shared/messages.js";
import { siteOf } from "./address.js";
import { describeFailure, Failure } from "./failure.js";
import { currentLabels, labelsToChoose } from "./labels.js";
import { imageName, reviewMessage } from "./message.js";
import type { CallNative, NativeFailure } from "./native.js";
import type {
	Chat,
	Choice,
	Snapshot,
	Store,
	StoredRemark,
	StoredSend,
	StoredSite,
} from "./store.js";

interface Dependencies {
	store: Store;
	callNative: CallNative;
	/** Makes the panel's small picture of a screenshot. Both are PNGs in base64. */
	makeThumbnail: (pngBase64: string) => Promise<string>;
	newId: () => string;
	/** The time in milliseconds. */
	now: () => number;
}

/** What a review that hasn't been sent before holds. */
interface NewReview {
	/** The chat of a refused try, when it's for the same target. */
	chat: Chat | undefined;
	/** The labels it asks for, all from the target's workspace. */
	labels: Array<Label>;
	remarks: Array<Remark>;
	target: Target;
	titles: Record<string, string>;
}

/** How one review of a send ended. */
type End =
	| Extract<StoredSend, { phase: "refused" | "sent" }>
	| { phase: "unconfirmed"; reason: string };

/** Multica looks a repeated submission up before it gives these, so it never accepted the first post. */
const NEVER_ACCEPTED = new Set([400, 409]);

/** The chat is archived or gone, so another try needs a new one. */
const CHAT_UNUSABLE = new Set([400, 404]);

const STOPPED_WHILE_SENDING =
	"The extension stopped before Multica answered, so the review may have arrived.";

/** How long a deleted remark can be put back. The interface offers it for 8 seconds, and asking takes a moment. */
const KEPT_DELETED = 10_000;

/** The longest title of a page that's kept, since the page chooses it. */
const LONGEST_TITLE = 300;

/** The remarks of each site, and how they're sent. */
export function createReviews({ callNative, makeThumbnail, newId, now, store }: Dependencies) {
	/** The remarks of each send under way, by site. */
	const sending = new Map<string, Array<string>>();

	function view(address: string, { labels = [], remarks, send, titles }: StoredSite): SiteView {
		return {
			address,
			labels,
			remarks: present(remarks),
			send: sendState(send, sending.get(siteOf(address))),
			titles,
		};
	}

	/** Changes a site's record, with its choice if given, and removes what was deleted too long ago to be put back. */
	function change(
		address: string,
		update: (stored: StoredSite) => Promise<StoredSite> | StoredSite,
		choice?: Choice,
	): Promise<SiteView> {
		const site = siteOf(address);
		return store.exclusive(site, async () => {
			const updated = await update(await store.site(site));
			const oldest = now() - KEPT_DELETED;
			const isKept = ({ deletedAt }: StoredRemark) =>
				deletedAt === undefined || deletedAt >= oldest;
			const remarks = updated.remarks.filter(isKept);
			const addresses = new Set(remarks.map((remark) => remark.address));
			const stored = {
				...updated,
				remarks,
				titles: Object.fromEntries(
					Object.entries(updated.titles).filter(([page]) => addresses.has(page)),
				),
			};
			await store.saveSite(site, stored, choice);
			const expired = updated.remarks.filter((remark) => !isKept(remark));
			if (expired.length > 0) {
				await store.removeImages(expired.map(({ id }) => id));
			}
			return view(address, stored);
		});
	}

	function assertUnlocked(address: string, stored: StoredSite, id: string) {
		const state = sendState(stored.send, sending.get(siteOf(address)));
		if ("lockedIds" in state && state.lockedIds.includes(id)) {
			throw new Failure(
				"remark_locked",
				"This remark is in a review that Multica hasn't confirmed yet, so it can't change.",
			);
		}
		if (!present(stored.remarks).some((remark) => remark.id === id)) {
			throw new Failure("remark_not_found", "This remark was already deleted or sent.");
		}
	}

	/** Claims the site's next send, so a second click or a second tab can't start another. */
	function claim(address: string, destination: Requests["send"]["input"] | undefined) {
		const site = siteOf(address);
		return store.exclusive(site, async () => {
			if (sending.has(site)) {
				throw new Failure("already_sending", "This review is being sent.");
			}
			const stored = await store.site(site);
			const { send, titles } = stored;
			if (send.phase === "unconfirmed") {
				sending.set(site, remarkIdsOf(send.snapshots));
				return { snapshots: send.snapshots };
			}
			if (!destination) {
				throw new Failure("nothing_to_retry", "This review isn't waiting for an answer any more.");
			}
			const { labelIds, ...choice } = destination;
			const saved = await store.choice(site);
			const chosen = stored.labels ?? [];
			if (labelIds && !(saved && sameTarget(saved, choice) && sameIds(chosen, labelIds))) {
				throw new Failure(
					"choice_changed",
					"The agent or the labels were changed somewhere else, so nothing was sent. Check them, then send again.",
				);
			}
			const remarks = present(stored.remarks);
			if (remarks.length === 0) {
				throw new Failure("nothing_to_send", "There are no remarks to send on this site.");
			}
			const isSameWorkspace = saved?.workspaceId === choice.workspaceId;
			await store.saveSite(site, { ...stored, labels: isSameWorkspace ? chosen : [] }, choice);
			sending.set(
				site,
				remarks.map((remark) => remark.id),
			);
			const { agentId, projectId, workspaceId } = choice;
			const target = { agentId, projectId, workspaceId };
			const chat = send.phase === "refused" ? send.chat : undefined;
			return {
				chat: chat && sameTarget(chat.target, target) ? chat : undefined,
				labels: labelIds ? chosen : [],
				remarks,
				target,
				titles,
			};
		});
	}

	/** Does every step before the post. A failure here means Multica never got the review. */
	async function prepare(
		address: string,
		{ chat: reusable, labels, remarks, target, titles }: NewReview,
	): Promise<{ snapshot: Snapshot } | { refused: StoredSend }> {
		const site = siteOf(address);
		let chat = reusable;
		const refused = (reason: string) => ({ refused: { chat, phase: "refused" as const, reason } });
		try {
			const { workspaceId } = target;
			const asked = await currentLabels(callNative, workspaceId, labels);
			const attachmentIds: Array<string> = [];
			for (const [index, remark] of remarks.entries()) {
				if (remark.picture === "none") {
					continue;
				}
				const pngBase64 = await store.image(remark.id);
				if (pngBase64 === undefined) {
					return refused(
						`The screenshot of remark ${index + 1} is missing. Delete the remark and make it again.`,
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
				const title = `Review of ${site}`;
				const created = await callNative("createChat", { ...target, title });
				if (!created.ok) {
					return refused(created.message);
				}
				chat = { id: created.value.chatId, target, url: created.value.url };
			}
			const snapshot: Snapshot = {
				attachmentIds,
				chat,
				content: reviewMessage({ labels: asked, remarks, site, titles }),
				remarkIds: remarks.map((remark) => remark.id),
				submissionId: newId(),
			};
			// Saved as unconfirmed before the post, so it's still true if the script stops during it.
			await change(address, (stored) => ({
				...stored,
				send: { phase: "unconfirmed", reason: STOPPED_WHILE_SENDING, snapshots: [snapshot] },
			}));
			return { snapshot };
		} catch (error) {
			return refused(describeFailure(error).message);
		}
	}

	async function post(snapshot: Snapshot, isRepeat: boolean): Promise<End> {
		const { attachmentIds, chat, content, submissionId } = snapshot;
		const reply = await callNative("sendMessage", {
			attachmentIds,
			chatId: chat.id,
			content,
			submissionId,
			workspaceId: chat.target.workspaceId,
		});
		if (!reply.ok) {
			return failedSend(reply, snapshot, isRepeat);
		}
		const lostImages = attachmentIds.filter((id) => !reply.value.attachmentIds.includes(id)).length;
		return { lostImages, phase: "sent", url: chat.url };
	}

	/** Posts reviews in turn, and saves how each one ended before the next. */
	async function postAll(address: string, snapshots: Array<Snapshot>, isRepeat: boolean) {
		const ended: Array<{ end: End; snapshot: Snapshot }> = [];
		for (const [index, snapshot] of snapshots.entries()) {
			const end = await post(snapshot, isRepeat);
			ended.push({ end, snapshot });
			const sentIds = end.phase === "sent" ? snapshot.remarkIds : [];
			// An earlier version's review asked for no labels, so the chosen ones are still for the next.
			const usedLabels = end.phase === "sent" && !snapshot.isMoved;
			await change(address, (stored) => ({
				...stored,
				labels: usedLabels ? [] : stored.labels,
				remarks: stored.remarks.filter((remark) => !sentIds.includes(remark.id)),
				send: sendAfter(ended, snapshots.slice(index + 1)),
			}));
			await store.removeImages(sentIds);
		}
		if (ended.some(({ end, snapshot }) => end.phase === "sent" && !snapshot.isMoved)) {
			await forgetOldPages(address);
		}
	}

	/** Removes the records an earlier version left for a site, once a review made since has been sent. */
	async function forgetOldPages(address: string) {
		const { movedFrom } = await store.site(siteOf(address));
		if (movedFrom) {
			// They go first, since a record that isn't listed any more would be moved again.
			await store.removePages(movedFrom);
			await change(address, ({ movedFrom: _, ...stored }) => stored);
		}
	}

	async function image({ id }: { id: string }): Promise<string> {
		const pngBase64 = await store.image(id);
		if (pngBase64 === undefined) {
			throw new Failure("image_not_found", "This screenshot is missing.");
		}
		return pngBase64;
	}

	/** Keeps a thumbnail for the next time, unless its remark went meanwhile. */
	async function keepThumbnail(address: string, id: string, thumbnail: string) {
		const site = siteOf(address);
		await store.exclusive(site, async () => {
			const { remarks } = await store.site(site);
			if (remarks.some((remark) => remark.id === id)) {
				await store.saveThumbnail(id, thumbnail);
			}
		});
	}

	return {
		addRemark(
			address: string,
			{ comment, environment, isPart, pngBase64, subject, title }: Requests["addRemark"]["input"],
		) {
			return change(address, async (stored) => {
				const id = newId();
				let picture: Remark["picture"] = "none";
				if (pngBase64 !== undefined) {
					await store.saveImage(id, pngBase64);
					picture = isPart ? "part" : "whole";
				}
				return {
					...stored,
					remarks: [...stored.remarks, { ...subject, address, comment, environment, id, picture }],
					titles: { ...stored.titles, [address]: shortened(title) },
				};
			});
		},

		/** Saves where the site's next review goes, and the labels it asks for. */
		choose(address: string, { labelIds, ...choice }: Requests["choose"]["input"]) {
			const site = siteOf(address);
			// Choices wait for each other, so the last one wins. They read Multica's list outside the site's own
			// lock, so a slow answer holds up no remark.
			return store.exclusive(`choice of ${site}`, async () => {
				const { workspaceId } = choice;
				const pick = await labelsToChoose(callNative, workspaceId, labelIds);
				const update = async (stored: StoredSite) => {
					if (sending.has(site) || stored.send.phase === "unconfirmed") {
						throw new Failure(
							"choice_locked",
							"The agent and the labels can't change until Multica confirms this review.",
						);
					}
					const saved = await store.choice(site);
					const isSameWorkspace = saved?.workspaceId === workspaceId;
					return { ...stored, labels: pick((isSameWorkspace && stored.labels) || []) };
				};
				return change(address, update, choice);
			});
		},

		/** Leaves the remark out of everything, and keeps it for a while so it can be put back. */
		deleteRemark(address: string, { id }: { id: string }) {
			return change(address, (stored) => {
				assertUnlocked(address, stored, id);
				return {
					...stored,
					remarks: stored.remarks.map((remark) =>
						remark.id === id ? { ...remark, deletedAt: now() } : remark,
					),
				};
			});
		},

		editRemark(address: string, { comment, id }: { comment: string; id: string }) {
			return change(address, (stored) => {
				assertUnlocked(address, stored, id);
				return {
					...stored,
					remarks: stored.remarks.map((remark) =>
						remark.id === id ? { ...remark, comment } : remark,
					),
				};
			});
		},

		image,

		restoreRemark(address: string, { id }: { id: string }) {
			return change(address, (stored) => {
				if (!stored.remarks.some((remark) => remark.id === id)) {
					throw new Failure("remark_not_found", "This remark can't be brought back any more.");
				}
				return {
					...stored,
					remarks: stored.remarks.map((remark) => {
						const { deletedAt: _, ...restored } = remark;
						return remark.id === id ? restored : remark;
					}),
				};
			});
		},

		async review(address: string): Promise<SiteView> {
			return view(address, await store.site(siteOf(address)));
		},

		/** Without a destination, it only sends what's unconfirmed again. */
		async send(address: string, destination?: Requests["send"]["input"]): Promise<SiteView> {
			const claimed = await claim(address, destination);
			try {
				if (claimed.snapshots) {
					await postAll(address, claimed.snapshots, true);
				} else {
					const prepared = await prepare(address, claimed);
					if ("refused" in prepared) {
						await change(address, (stored) => ({ ...stored, send: prepared.refused }));
					} else {
						await postAll(address, [prepared.snapshot], false);
					}
				}
			} finally {
				sending.delete(siteOf(address));
			}
			return this.review(address);
		},

		startOver(address: string) {
			return change(address, (stored) => {
				if (sending.has(siteOf(address))) {
					throw new Failure("already_sending", "This review is being sent.");
				}
				return stored.send.phase === "unconfirmed"
					? { ...stored, send: { phase: "idle" } }
					: stored;
			});
		},

		/** A remark's screenshot at the size the panel shows, made from the saved one the first time. */
		async thumbnail(address: string, { id }: { id: string }): Promise<string> {
			const kept = await store.thumbnail(id);
			if (kept !== undefined) {
				return kept;
			}
			// One at a time, since each one decodes a whole screenshot.
			const thumbnail = await store.exclusive("thumbnails", async () =>
				makeThumbnail(await image({ id })),
			);
			// One that can't be kept, say when the storage is full, still shows, and is made again the next time.
			await keepThumbnail(address, id, thumbnail).catch(() => {});
			return thumbnail;
		},
	};
}

/** The remarks that weren't deleted. */
const present = (remarks: ReadonlyArray<StoredRemark>): Array<Remark> =>
	remarks.filter(({ deletedAt }) => deletedAt === undefined);

/** Cuts between characters, since half a character can't be sent. */
const shortened = (title: string) => Array.from(title.trim()).slice(0, LONGEST_TITLE).join("");

const remarkIdsOf = (snapshots: ReadonlyArray<Snapshot>) =>
	snapshots.flatMap(({ remarkIds }) => remarkIds);

/** Where a site's send stands after some of its reviews ended, with the others still to be tried. */
function sendAfter(
	ended: ReadonlyArray<{ end: End; snapshot: Snapshot }>,
	waiting: ReadonlyArray<Snapshot>,
): StoredSend {
	const ends = ended.map(({ end }) => end);
	const snapshots = [
		...ended.flatMap(({ end, snapshot }) => (end.phase === "unconfirmed" ? [snapshot] : [])),
		...waiting,
	];
	if (snapshots.length > 0) {
		const reason = ends.find((end) => end.phase === "unconfirmed")?.reason ?? STOPPED_WHILE_SENDING;
		return { phase: "unconfirmed", reason, snapshots };
	}
	const refused = ends.find((end) => end.phase === "refused");
	const sent = ends.filter((end) => end.phase === "sent");
	const last = sent.at(-1);
	if (refused || !last) {
		return refused ?? { phase: "idle" };
	}
	return { ...last, lostImages: sent.reduce((total, { lostImages }) => total + lostImages, 0) };
}

function failedSend(reply: NativeFailure, snapshot: Snapshot, isRepeat: boolean): End {
	const { delivery, message: reason, status } = reply;
	const neverAccepted = isRepeat
		? status !== undefined && NEVER_ACCEPTED.has(status)
		: delivery === "refused";
	if (!neverAccepted) {
		return { phase: "unconfirmed", reason };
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
			return {
				lockedIds: remarkIdsOf(stored.snapshots),
				phase: "unconfirmed",
				reason: stored.reason,
			};
		case "idle":
		case "sent":
			return stored;
	}
}

/** Whether the ids are those of the labels, in any order. */
function sameIds(labels: ReadonlyArray<Label>, ids: ReadonlyArray<string>): boolean {
	const wanted = new Set(ids);
	return wanted.size === labels.length && labels.every(({ id }) => wanted.has(id));
}

function sameTarget(one: Target, other: Target): boolean {
	return (
		one.workspaceId === other.workspaceId &&
		one.projectId === other.projectId &&
		one.agentId === other.agentId
	);
}
