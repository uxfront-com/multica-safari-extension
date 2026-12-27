import { expect, test } from "vitest";

import { background, DESTINATION, DRAWN, OTHER_PAGE, PAGE, TEXT } from "../support/background.js";
import { ANSWER_LOST, answered, UNREACHABLE } from "../support/fake-multica.js";

/** A review of 2 pages, each with a text and an area. */
async function review() {
	const app = background();
	for (const page of [PAGE, OTHER_PAGE]) {
		await app.reviews.addRemark(page, TEXT);
		await app.reviews.addRemark(page, DRAWN);
	}
	const { remarks } = await app.reviews.review(PAGE);
	return { ...app, ids: remarks.map(({ id }) => id), remarks };
}

test.each([UNREACHABLE, answered(401), answered(403)])(
	"after “$message” every remark and picture is kept and unlocked on both pages",
	async (failure) => {
		for (const op of ["upload", "createChat", "sendMessage"] as const) {
			const { ids, multica, remarks, reviews } = await review();
			multica.failures.set(op, failure);
			await reviews.send(PAGE, DESTINATION);
			for (const page of [PAGE, OTHER_PAGE]) {
				const after = await reviews.review(page);
				expect(after.send).toEqual({ phase: "refused", reason: failure.message });
				expect(after.remarks).toEqual(remarks);
			}
			for (const id of [ids[1], ids[3]]) {
				expect(await reviews.image({ id: id ?? "" })).toBe(DRAWN.pngBase64);
			}
			for (const id of ids) {
				await reviews.editRemark(PAGE, { comment: "Changed", id });
			}
			multica.failures.clear();
			expect((await reviews.send(OTHER_PAGE, DESTINATION)).send.phase).toBe("sent");
			expect(multica.held.size).toBe(1);
		}
	},
);

test("after a lost answer both pages are locked, a new remark can be added, and Multica holds 1 review", async () => {
	const { ids, multica, remarks, reviews } = await review();
	multica.losesAnswer = true;
	await reviews.send(PAGE, DESTINATION);
	for (const page of [PAGE, OTHER_PAGE]) {
		const after = await reviews.review(page);
		expect(after.send).toEqual({
			lockedIds: ids,
			phase: "unconfirmed",
			reason: ANSWER_LOST.message,
		});
		expect(after.remarks).toEqual(remarks);
	}
	for (const id of ids) {
		await expect(reviews.editRemark(PAGE, { comment: "x", id })).rejects.toThrow("confirmed");
		await expect(reviews.deleteRemark(OTHER_PAGE, { id })).rejects.toThrow("confirmed");
	}
	expect(await reviews.image({ id: ids[3] ?? "" })).toBe(DRAWN.pngBase64);
	const third = "https://shop.example/third";
	await reviews.addRemark(third, { ...TEXT, comment: "Next review" });

	const settled = await reviews.send(OTHER_PAGE);
	const [first, second] = multica.requestsFor("sendMessage");
	expect(second).toEqual(first);
	expect(multica.held.size).toBe(1);
	expect(settled.send.phase).toBe("sent");
	expect(settled.remarks.map(({ address }) => address)).toEqual([third]);
	await expect(reviews.image({ id: ids[3] ?? "" })).rejects.toThrow("missing");
});

test("one site sends one review at a time, from whichever page, and another site isn't held up", async () => {
	const { multica, reviews } = await review();
	const release = multica.hold(({ op }) => op === "createChat");
	const first = reviews.send(PAGE, DESTINATION);
	await expect(reviews.send(OTHER_PAGE, DESTINATION)).rejects.toThrow("being sent");
	await expect(reviews.startOver(OTHER_PAGE)).rejects.toThrow("being sent");
	expect((await reviews.review(OTHER_PAGE)).send.phase).toBe("sending");

	const other = "https://docs.example/";
	await reviews.addRemark(other, TEXT);
	expect((await reviews.review(other)).send.phase).toBe("idle");
	release();
	expect((await first).send.phase).toBe("sent");
	expect((await reviews.send(other, DESTINATION)).send.phase).toBe("sent");
});

test("a retry under way keeps both pages locked", async () => {
	const { ids, multica, reviews } = await review();
	multica.failures.set("sendMessage", ANSWER_LOST);
	await reviews.send(PAGE, DESTINATION);
	multica.failures.clear();
	const release = multica.hold(({ op }) => op === "sendMessage");
	const retry = reviews.send(PAGE);
	await expect.poll(() => multica.requestsFor("sendMessage").length).toBe(2);
	expect((await reviews.review(OTHER_PAGE)).send).toEqual({ lockedIds: ids, phase: "sending" });
	await expect(reviews.deleteRemark(OTHER_PAGE, { id: ids[2] ?? "" })).rejects.toThrow();
	release();
	expect((await retry).remarks).toEqual([]);
});
