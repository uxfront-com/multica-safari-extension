import { expect, test } from "vitest";

import type { NativeFailure } from "../../src/background/native.js";
import { background, DESTINATION, DRAWN, PAGE, TARGET, TEXT } from "../support/background.js";
import { ANSWER_LOST, answered, UNREACHABLE } from "../support/fake-multica.js";

/** A page with one text and one area remark. */
async function review() {
	const app = background();
	await app.reviews.addRemark(PAGE, TEXT);
	const { remarks } = await app.reviews.addRemark(PAGE, DRAWN);
	const ids = remarks.map((remark) => remark.id);
	return { ...app, ids, textId: ids[0] ?? "" };
}

test("a success gives the link and empties the review", async () => {
	const { multica, reviews } = await review();
	const page = await reviews.send(PAGE, DESTINATION);

	expect(page.send).toEqual({
		lostImages: 0,
		phase: "sent",
		url: "https://app.example/studio/chat?session=chat-2",
	});
	expect(page.remarks).toEqual([]);
	expect(multica.requests.map((request) => request.op)).toEqual([
		"upload",
		"createChat",
		"sendMessage",
	]);
	expect(multica.requestsFor("upload")[0]).toMatchObject({
		name: "remark-2.png",
		pngBase64: "iVBORw0",
		workspaceId: TARGET.workspaceId,
	});
	expect(multica.requestsFor("createChat")[0]).toMatchObject(TARGET);
	expect(multica.requestsFor("sendMessage")[0]).toMatchObject({
		attachmentIds: ["image-1"],
		chatId: "chat-2",
	});
});

test.each<[string, NativeFailure]>([
	["an unreachable server", UNREACHABLE],
	["a 401", answered(401)],
	["a 403", answered(403)],
])("%s gives a reason and keeps every remark, and a second try sends them", async (_, failure) => {
	for (const op of ["upload", "createChat", "sendMessage"] as const) {
		const { ids, multica, reviews } = await review();
		multica.failures.set(op, failure);
		const page = await reviews.send(PAGE, DESTINATION);
		expect(page.send).toEqual({ phase: "refused", reason: failure.message });
		expect(page.remarks.map((remark) => remark.id)).toEqual(ids);

		multica.failures.clear();
		expect((await reviews.send(PAGE, DESTINATION)).send.phase).toBe("sent");
		expect(multica.held.size).toBe(1);
	}
});

test("a lost answer before the post is a refusal, since Multica never got the review", async () => {
	for (const op of ["upload", "createChat"] as const) {
		const { multica, reviews } = await review();
		multica.failures.set(op, ANSWER_LOST);
		expect((await reviews.send(PAGE, DESTINATION)).send.phase).toBe("refused");
	}
});

test.each([
	{ ...TARGET, agentId: "agent-9" },
	{ ...TARGET, projectId: "project-9" },
	{ agentId: "agent-2", projectId: "project-2", workspaceId: "workspace-2" },
])("after a refusal, a new target gets a new chat and its own images", async (target) => {
	const { multica, reviews } = await review();
	multica.failures.set("sendMessage", answered(403));
	await reviews.send(PAGE, DESTINATION);
	multica.failures.clear();
	await reviews.send(PAGE, { ...target, agentName: "Another" });

	expect(multica.requestsFor("createChat").at(-1)).toMatchObject(target);
	expect(multica.requestsFor("createChat")).toHaveLength(2);
	expect(multica.requestsFor("upload").map((request) => request.workspaceId)).toEqual([
		TARGET.workspaceId,
		target.workspaceId,
	]);
	const [first, second] = multica.requestsFor("sendMessage");
	expect(second?.chatId).not.toBe(first?.chatId);
	expect(second?.submissionId).not.toBe(first?.submissionId);
	expect(second?.workspaceId).toBe(target.workspaceId);
});

test("after a refusal, the same target keeps its chat and sends the current remarks", async () => {
	const { multica, reviews, textId } = await review();
	multica.failures.set("sendMessage", answered(403));
	await reviews.send(PAGE, DESTINATION);
	multica.failures.clear();
	await reviews.editRemark(PAGE, { comment: "Old price", id: textId });
	await reviews.send(PAGE, DESTINATION);

	expect(multica.requestsFor("createChat")).toHaveLength(1);
	expect(multica.requestsFor("sendMessage").at(-1)?.content).toContain("> Old price");
});

test.each([400, 404])("a chat that answers %i isn't used again", async (status) => {
	const { multica, reviews } = await review();
	multica.failures.set("sendMessage", answered(status));
	await reviews.send(PAGE, DESTINATION);
	multica.failures.clear();
	await reviews.send(PAGE, DESTINATION);
	expect(multica.requestsFor("createChat")).toHaveLength(2);
});

test("after a lost answer, new and changed remarks leave the retry as it was, and Multica holds it once", async () => {
	const { ids, multica, reviews, textId } = await review();
	multica.losesAnswer = true;
	const lost = await reviews.send(PAGE, DESTINATION);
	expect(lost.send).toEqual({ lockedIds: ids, phase: "unconfirmed", reason: ANSWER_LOST.message });

	const added = await reviews.addRemark(PAGE, { ...TEXT, comment: "One more" });
	await expect(reviews.editRemark(PAGE, { comment: "x", id: textId })).rejects.toThrow(
		"hasn't confirmed",
	);
	await expect(reviews.deleteRemark(PAGE, { id: textId })).rejects.toThrow("hasn't confirmed");
	const extraId = added.remarks.at(-1)?.id ?? "";
	await reviews.deleteRemark(PAGE, { id: extraId });
	await reviews.addRemark(PAGE, { ...TEXT, comment: "Next review" });

	// Another target doesn't change where an unconfirmed review goes.
	const settled = await reviews.send(PAGE, { ...DESTINATION, agentId: "agent-9" });
	const [first, second] = multica.requestsFor("sendMessage");
	expect(second).toEqual(first);
	expect(multica.held.size).toBe(1);
	expect(settled.send.phase).toBe("sent");
	expect(settled.remarks.map((remark) => remark.comment)).toEqual(["Next review"]);
});

test.each([400, 409])(
	"a repeat that gets a %i was never accepted, so it unlocks",
	async (status) => {
		const { multica, reviews, textId } = await review();
		multica.failures.set("sendMessage", ANSWER_LOST);
		await reviews.send(PAGE, DESTINATION);
		multica.failures.set("sendMessage", answered(status));
		const page = await reviews.send(PAGE, DESTINATION);
		expect(page.send.phase).toBe("refused");
		await reviews.editRemark(PAGE, { comment: "Old price", id: textId });
	},
);

test.each<[string, NativeFailure]>([
	["an unreachable server", UNREACHABLE],
	["another lost answer", ANSWER_LOST],
	["a 401", answered(401)],
	["a 403", answered(403)],
	["a 404", answered(404)],
	["a 500", answered(500)],
])("a repeat that gets %s proves nothing, so it stays unconfirmed", async (_, failure) => {
	const { ids, multica, reviews } = await review();
	multica.failures.set("sendMessage", ANSWER_LOST);
	await reviews.send(PAGE, DESTINATION);
	multica.failures.set("sendMessage", failure);
	const page = await reviews.send(PAGE, DESTINATION);
	expect(page.send).toEqual({ lockedIds: ids, phase: "unconfirmed", reason: failure.message });
});

test("a script that stops while posting leaves the review unconfirmed", async () => {
	const app = await review();
	app.multica.beforeAnswer = (request) =>
		request.op === "sendMessage" ? new Promise(() => {}) : undefined;
	void app.reviews.send(PAGE, DESTINATION);
	await expect.poll(() => app.multica.requestsFor("sendMessage").length).toBe(1);

	const { reviews } = app.restart();
	app.multica.beforeAnswer = () => {};
	expect((await reviews.review(PAGE)).send).toMatchObject({
		lockedIds: app.ids,
		phase: "unconfirmed",
	});
	expect((await reviews.send(PAGE, DESTINATION)).send.phase).toBe("sent");
	const [first, second] = app.multica.requestsFor("sendMessage");
	expect(second).toEqual(first);
});

test("starting over unlocks the remarks and sends a new review", async () => {
	const { multica, reviews, textId } = await review();
	multica.failures.set("sendMessage", ANSWER_LOST);
	await reviews.send(PAGE, DESTINATION);
	expect((await reviews.startOver(PAGE)).send).toEqual({ phase: "idle" });
	multica.failures.clear();
	await reviews.editRemark(PAGE, { comment: "Old price", id: textId });
	await reviews.send(PAGE, DESTINATION);
	const [first, second] = multica.requestsFor("sendMessage");
	expect(second?.submissionId).not.toBe(first?.submissionId);
	expect(second?.content).toContain("> Old price");
});

test("locks the remarks and refuses a second send while one is under way", async () => {
	const { ids, multica, reviews, textId } = await review();
	const releases: Array<() => void> = [];
	multica.beforeAnswer = (request) =>
		request.op === "upload"
			? new Promise((resolve) => {
					releases.push(resolve);
				})
			: undefined;
	const first = reviews.send(PAGE, DESTINATION);
	await expect(reviews.send(PAGE, DESTINATION)).rejects.toThrow("being sent");
	await expect.poll(() => multica.requestsFor("upload").length).toBe(1);
	expect((await reviews.review(PAGE)).send).toEqual({ lockedIds: ids, phase: "sending" });
	await expect(reviews.editRemark(PAGE, { comment: "x", id: textId })).rejects.toThrow();
	await expect(reviews.startOver(PAGE)).rejects.toThrow("being sent");
	await reviews.addRemark(PAGE, { ...TEXT, comment: "Next review" });

	for (const release of releases) {
		release();
	}
	const page = await first;
	expect(page.send.phase).toBe("sent");
	expect(page.remarks.map((remark) => remark.comment)).toEqual(["Next review"]);
	expect(multica.held.size).toBe(1);
});

test("counts the screenshots Multica left off the message", async () => {
	const { multica, reviews } = await review();
	multica.dropsAttachments = true;
	expect((await reviews.send(PAGE, DESTINATION)).send).toMatchObject({
		lostImages: 1,
		phase: "sent",
	});
});

test("names the remark whose screenshot is missing", async () => {
	const { ids, multica, reviews, store } = await review();
	await store.removeImages(ids);
	expect((await reviews.send(PAGE, DESTINATION)).send).toEqual({
		phase: "refused",
		reason: "The screenshot of remark 2 is missing. Delete the remark and make it again.",
	});
	expect(multica.requests).toEqual([]);
});

test("a storage failure before the post is a refusal, and nothing is posted", async () => {
	const { multica, reviews, store } = await review();
	const { saveSite } = store;
	store.saveSite = async (site, stored) => {
		if (stored.send.phase === "unconfirmed") {
			throw new Error("The quota was exceeded");
		}
		await saveSite(site, stored);
	};
	expect((await reviews.send(PAGE, DESTINATION)).send).toEqual({
		phase: "refused",
		reason: "The quota was exceeded",
	});
	expect(multica.requestsFor("sendMessage")).toEqual([]);
});

test("a site without remarks sends nothing", async () => {
	const { multica, reviews } = background();
	await expect(reviews.send(PAGE, DESTINATION)).rejects.toThrow("no remarks");
	expect(multica.requests).toEqual([]);
});

test("a native part that breaks off while posting leaves the review unconfirmed", async () => {
	const { multica, reviews } = await review();
	multica.beforeAnswer = (request) => {
		if (request.op === "sendMessage") {
			throw new Error("The connection was interrupted");
		}
	};
	expect((await reviews.send(PAGE, DESTINATION)).send).toMatchObject({ phase: "unconfirmed" });
});

test("deletes the screenshots once they're sent, and keeps them until then", async () => {
	const { ids, multica, reviews } = await review();
	const id = ids[1] ?? "";
	multica.failures.set("sendMessage", UNREACHABLE);
	await reviews.send(PAGE, DESTINATION);
	expect(await reviews.image({ id })).toBe("iVBORw0");

	multica.failures.clear();
	await reviews.send(PAGE, DESTINATION);
	await expect(reviews.image({ id })).rejects.toThrow("missing");
});

test("remembers the target even when the send is refused", async () => {
	const { multica, reviews, store } = await review();
	multica.failures.set("upload", UNREACHABLE);
	await reviews.send(PAGE, DESTINATION);
	expect(await store.choice("https://shop.example")).toEqual(DESTINATION);
});

test("a retry repeats an unconfirmed review, and never sends one that has settled", async () => {
	const { multica, reviews } = await review();
	await expect(reviews.send(PAGE)).rejects.toThrow("isn't waiting");
	multica.losesAnswer = true;
	await reviews.send(PAGE, DESTINATION);

	expect((await reviews.send(PAGE)).send.phase).toBe("sent");
	await reviews.addRemark(PAGE, TEXT);
	await expect(reviews.send(PAGE)).rejects.toThrow("isn't waiting");
	expect(multica.held.size).toBe(1);
});
