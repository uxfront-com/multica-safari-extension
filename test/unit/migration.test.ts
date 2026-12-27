import { describe, expect, test } from "vitest";

import { movePages } from "../../src/background/migrate.js";
import type { StorageArea } from "../../src/background/store.js";
import { background, DESTINATION, OTHER_PAGE, PAGE, TARGET, TEXT } from "../support/background.js";
import { ANSWER_LOST, answered, LAB } from "../support/fake-multica.js";
import { memoryStorage } from "../support/memory-storage.js";
import { RECORDS } from "../support/records-5501e4c.js";

const SHOP = "https://shop.example";
const DOCS = "https://docs.example/guide";
const OLD_CART = RECORDS["page:https://shop.example/cart"];
const OLD_CHECKOUT = RECORDS["page:https://shop.example/checkout"];

const withKeys = () => memoryStorage(RECORDS);
/** Safari from 17.2 to 18.3. */
const withoutKeys = (): StorageArea => {
	const { getKeys: _, ...area } = memoryStorage(RECORDS);
	return area;
};

const everything = (area: StorageArea) => area.get(null);

async function moved(area: StorageArea) {
	const app = background(area);
	await movePages(area, app.store);
	return { ...app, area };
}

for (const [name, storage] of [
	["with getKeys", withKeys],
	["without getKeys", withoutKeys],
] as const) {
	describe(name, () => {
		test("every remark, picture and target is there after the move", async () => {
			const { reviews, store, targets } = await moved(storage());
			const { remarks, send } = await reviews.review(PAGE);
			expect(remarks).toEqual([
				{ ...OLD_CART.remarks[0], address: PAGE, picture: "none" },
				{ ...OLD_CART.remarks[1], address: PAGE, picture: "whole" },
				{ ...OLD_CHECKOUT.remarks[0], address: OTHER_PAGE, picture: "none" },
				{ ...OLD_CHECKOUT.remarks[1], address: OTHER_PAGE, picture: "whole" },
			]);
			expect(send).toEqual({
				lockedIds: ["id-3", "id-4", "id-5"],
				phase: "unconfirmed",
				reason: ANSWER_LOST.message,
			});
			expect(await reviews.image({ id: "id-4" })).toBe("iVBORw0CART");
			expect(await reviews.image({ id: "id-8" })).toBe("iVBORw0OUT");
			expect(await store.choice(SHOP)).toEqual(TARGET);
			expect(await targets.sendTarget(PAGE)).toEqual({ agentName: "Triager", target: TARGET });

			const docs = await reviews.review(DOCS);
			expect(docs.remarks).toMatchObject([{ address: DOCS, comment: "Blurry", kind: "area" }]);
			expect(docs.send).toEqual({ phase: "idle" });
		});

		test("the old records stay as they were, and a second run changes nothing", async () => {
			const { area, store } = await moved(storage());
			const after = await everything(area);
			expect(after).toMatchObject(RECORDS);
			await movePages(area, store);
			expect(await everything(area)).toEqual(after);
		});

		test("a move that stops halfway loses nothing, and goes on at the next start", async () => {
			const whole = await everything((await moved(storage())).area);
			for (let writes = 0; writes < 3; writes += 1) {
				const area = storage();
				let left = writes;
				const stopping: StorageArea = {
					...area,
					set: async (items) => {
						if (left === 0) {
							throw new Error("The quota was exceeded");
						}
						left -= 1;
						await area.set(items);
					},
				};
				await expect(moved(stopping)).rejects.toThrow("quota");
				expect(await everything(area)).toMatchObject(RECORDS);
				await moved(area);
				expect(await everything(area)).toEqual(whole);
			}
		});

		test("all of them are sent, the unconfirmed ones exactly as they were", async () => {
			const { multica, reviews } = await moved(storage());
			const retried = await reviews.send(PAGE);
			const posts = multica.requestsFor("sendMessage");
			for (const [index, { snapshot }] of [OLD_CART.send, OLD_CHECKOUT.send].entries()) {
				expect(posts[index]).toEqual({
					attachmentIds: snapshot.attachmentIds,
					chatId: snapshot.chat.id,
					content: snapshot.content,
					op: "sendMessage",
					submissionId: snapshot.submissionId,
					workspaceId: "workspace-1",
				});
			}
			expect(retried.send.phase).toBe("sent");
			expect(retried.remarks.map(({ comment }) => comment)).toEqual(["Too close"]);

			expect((await reviews.send(PAGE, DESTINATION)).remarks).toEqual([]);
			const lab = {
				agentId: "agent-2",
				agentName: "Tester",
				projectId: "project-2",
				workspaceId: LAB.id,
			};
			expect((await reviews.send(DOCS, lab)).remarks).toEqual([]);
			expect(multica.requestsFor("upload").map(({ pngBase64 }) => pngBase64)).toEqual([
				"iVBORw0OUT",
				"iVBORw0DOCS",
			]);
			expect(multica.held.size).toBe(4);
		});
	});
}

test("reads no screenshot where Safari can list the keys", async () => {
	const area = withKeys();
	const read: Array<unknown> = [];
	await moved({
		...area,
		get: async (keys) => {
			read.push(keys);
			return area.get(keys);
		},
	});
	expect(read).not.toContain(null);
	expect(JSON.stringify(read)).not.toContain("image:");
});

test("later starts read one record", async () => {
	const { area, store } = await moved(withoutKeys());
	const read: Array<unknown> = [];
	await movePages(
		{
			...area,
			get: async (keys) => {
				read.push(keys);
				return area.get(keys);
			},
		},
		store,
	);
	expect(read).toEqual(["pagesMoved"]);
});

test("a new installation has nothing to move", async () => {
	const { area } = await moved(memoryStorage());
	expect(await everything(area)).toEqual({ pagesMoved: true });
});

test("remarks made after a failed move stay, behind the older ones", async () => {
	const area = withKeys();
	const { reviews } = background(area);
	await reviews.addRemark(PAGE, { ...TEXT, comment: "Newer" });
	const { remarks, send } = await (await moved(area)).reviews.review(PAGE);
	expect(remarks.map(({ comment }) => comment)).toEqual([
		"Wrong price",
		"Cut off",
		"Typo",
		"Too close",
		"Newer",
	]);
	expect(send.phase).toBe("unconfirmed");
});

test("a review left unconfirmed after a failed move is retried with the older ones", async () => {
	const area = withKeys();
	const before = background(area);
	await before.reviews.addRemark(PAGE, { ...TEXT, comment: "Newer" });
	before.multica.failures.set("sendMessage", ANSWER_LOST);
	await before.reviews.send(PAGE, DESTINATION);

	const { multica, reviews } = await moved(area);
	const { remarks, send } = await reviews.send(PAGE);
	expect(send.phase).toBe("sent");
	expect(remarks.map(({ comment }) => comment)).toEqual(["Too close"]);
	expect(multica.held.size).toBe(3);
});

test("a site's old records go once its first review from this version is sent, and no other site's", async () => {
	const { area, multica, reviews } = await moved(withKeys());
	const oldKeys = async () =>
		Object.keys(await everything(area)).filter((key) => key.startsWith("page:"));
	const all = await oldKeys();
	await reviews.send(PAGE);
	expect(await oldKeys()).toEqual(all);

	multica.failures.set("sendMessage", ANSWER_LOST);
	await reviews.send(PAGE, DESTINATION);
	expect(await oldKeys()).toEqual(all);
	multica.failures.clear();
	await reviews.send(PAGE);
	expect(await oldKeys()).toEqual([`page:${DOCS}`]);
});

test("a retry that settles one of two keeps the other locked", async () => {
	const { multica, reviews } = await moved(withKeys());
	multica.beforeAnswer = ({ op }) => {
		if (op === "sendMessage" && multica.requestsFor("sendMessage").length === 2) {
			multica.failures.set("sendMessage", answered(500));
		}
	};
	const { remarks, send } = await reviews.send(PAGE);
	expect(send).toEqual({
		lockedIds: ["id-5"],
		phase: "unconfirmed",
		reason: "Multica answered 500.",
	});
	expect(remarks.map(({ id }) => id)).toEqual(["id-5", "id-8"]);
	multica.failures.clear();
	multica.beforeAnswer = () => {};
	expect((await reviews.send(PAGE)).send.phase).toBe("sent");
	expect(multica.held.size).toBe(2);
});

test("a retry that sends one and is refused the other says so, and unlocks what's left", async () => {
	const { multica, reviews } = await moved(withKeys());
	multica.failures.set("sendMessage", answered(409));
	multica.beforeAnswer = ({ op }) => {
		if (op === "sendMessage" && multica.requestsFor("sendMessage").length === 2) {
			multica.failures.clear();
		}
	};
	const { remarks, send } = await reviews.send(PAGE);
	expect(send).toEqual({ phase: "refused", reason: "Multica answered 409." });
	expect(remarks.map(({ id }) => id)).toEqual(["id-3", "id-4", "id-8"]);
	await reviews.editRemark(PAGE, { comment: "Free again", id: "id-3" });
});

test("a script that stops between two retries repeats only the one that's left", async () => {
	const app = await moved(withKeys());
	app.multica.beforeAnswer = ({ op }) =>
		op === "sendMessage" && app.multica.requestsFor("sendMessage").length === 2
			? new Promise(() => {})
			: undefined;
	void app.reviews.send(PAGE);
	await expect.poll(() => app.multica.requestsFor("sendMessage").length).toBe(2);
	const { reviews } = app.restart();
	app.multica.beforeAnswer = () => {};
	expect((await reviews.review(PAGE)).send).toMatchObject({ lockedIds: ["id-5"] });
	await reviews.send(PAGE);
	expect(app.multica.requestsFor("sendMessage")).toHaveLength(3);
	expect(app.multica.held.size).toBe(2);
});

test("starting over unlocks every page at once", async () => {
	const { reviews } = await moved(withKeys());
	const { remarks, send } = await reviews.startOver(OTHER_PAGE);
	expect(send).toEqual({ phase: "idle" });
	expect(remarks).toHaveLength(4);
});

test("skips a record it can't read, and moves the rest", async () => {
	const area = memoryStorage({ ...RECORDS, "page:https://shop.example/broken": null });
	const { reviews } = await moved(area);
	expect((await reviews.review(PAGE)).remarks).toHaveLength(4);
});
