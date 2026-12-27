import { expect, test } from "vitest";

import { background, DESTINATION, DRAWN, PAGE, TEXT } from "../support/background.js";
import { ANSWER_LOST } from "../support/fake-multica.js";

const UNDO_TIME = 8000;

/** Three remarks, with the middle one, which has a picture, deleted. */
async function deleted() {
	const app = background();
	await app.reviews.addRemark(PAGE, { ...TEXT, comment: "First" });
	await app.reviews.addRemark(PAGE, { ...DRAWN, comment: "Second" });
	const { remarks } = await app.reviews.addRemark(PAGE, { ...TEXT, comment: "Third" });
	const id = remarks[1]?.id ?? "";
	return { ...app, before: remarks, id, left: await app.reviews.deleteRemark(PAGE, { id }) };
}

const comments = ({ remarks }: { remarks: Array<{ comment: string }> }) =>
	remarks.map(({ comment }) => comment);

test("a deleted remark is in no view and no send", async () => {
	const { left, multica, reviews } = await deleted();
	expect(comments(left)).toEqual(["First", "Third"]);
	expect(comments(await reviews.review(PAGE))).toEqual(["First", "Third"]);

	await reviews.send(PAGE, DESTINATION);
	expect(multica.requestsFor("upload")).toEqual([]);
	expect(multica.requestsFor("sendMessage")[0]?.content).toContain("left 2 remarks");
	expect(multica.requestsFor("sendMessage")[0]?.content).not.toContain("Second");
});

test("it comes back in its place with its picture, also after the script restarts", async () => {
	const { before, clock, id, restart } = await deleted();
	const { reviews, ...again } = restart();
	again.clock.now = clock.now + UNDO_TIME;
	expect((await reviews.restoreRemark(PAGE, { id })).remarks).toEqual(before);
	expect(await reviews.image({ id })).toBe(DRAWN.pngBase64);
});

test("it's still there 8 seconds later, whatever else changed", async () => {
	const { before, clock, id, reviews } = await deleted();
	clock.now += UNDO_TIME;
	await reviews.addRemark(PAGE, { ...TEXT, comment: "Fourth" });
	const { remarks } = await reviews.restoreRemark(PAGE, { id });
	expect(remarks.slice(0, 3)).toEqual(before);
});

test("what's older goes at the next change, with its picture", async () => {
	const { clock, id, reviews, store } = await deleted();
	clock.now += 60_000;
	expect(await store.image(id)).toBe(DRAWN.pngBase64);
	await reviews.addRemark(PAGE, TEXT);
	expect(await store.image(id)).toBeUndefined();
	expect((await store.site("https://shop.example")).remarks).toHaveLength(3);
	await expect(reviews.restoreRemark(PAGE, { id })).rejects.toThrow("can't be brought back");
});

test("it comes back after the others were sent, and wasn't sent with them", async () => {
	const { id, multica, reviews } = await deleted();
	await reviews.send(PAGE, DESTINATION);
	expect(comments(await reviews.restoreRemark(PAGE, { id }))).toEqual(["Second"]);
	expect((await reviews.send(PAGE, DESTINATION)).send.phase).toBe("sent");
	expect(multica.requestsFor("sendMessage")[1]?.content).toContain("> Second");
	expect(multica.requestsFor("upload")).toHaveLength(1);
});

test("it can't be edited or deleted again, and a second undo changes nothing", async () => {
	const { before, id, reviews } = await deleted();
	await expect(reviews.editRemark(PAGE, { comment: "x", id })).rejects.toThrow("already deleted");
	await expect(reviews.deleteRemark(PAGE, { id })).rejects.toThrow("already deleted");
	await reviews.restoreRemark(PAGE, { id });
	expect((await reviews.restoreRemark(PAGE, { id })).remarks).toEqual(before);
});

test("a site whose remarks are all deleted has nothing to send", async () => {
	const { reviews } = background();
	const { remarks } = await reviews.addRemark(PAGE, TEXT);
	await reviews.deleteRemark(PAGE, { id: remarks[0]?.id ?? "" });
	await expect(reviews.send(PAGE, DESTINATION)).rejects.toThrow("no remarks to send");
});

test("it can be put back while a review is unconfirmed", async () => {
	const { id, multica, reviews } = await deleted();
	multica.failures.set("sendMessage", ANSWER_LOST);
	await reviews.send(PAGE, DESTINATION);
	const { remarks, send } = await reviews.restoreRemark(PAGE, { id });
	expect(comments({ remarks })).toEqual(["First", "Second", "Third"]);
	expect(send).toMatchObject({ lockedIds: [remarks[0]?.id, remarks[2]?.id] });
});
