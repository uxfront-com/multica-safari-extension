import { expect, test } from "vitest";

import { background, DRAWN, PAGE, TEXT } from "../support/background.js";

test("keeps text and area remarks after the script restarts", async () => {
	const app = background();
	await app.reviews.addRemark(PAGE, TEXT);
	await app.reviews.addRemark(PAGE, DRAWN);

	const { reviews } = app.restart();
	const { remarks, send } = await reviews.review(PAGE);
	expect(remarks).toMatchObject([
		{ ...TEXT.subject, address: PAGE, comment: "Wrong price", picture: "none" },
		{ ...DRAWN.subject, address: PAGE, comment: "Cut off", picture: "whole" },
	]);
	expect(send).toEqual({ phase: "idle" });
	expect(await reviews.image({ id: remarks[1]?.id ?? "" })).toBe("iVBORw0");
});

test("edits one remark, and deletes one", async () => {
	const { reviews } = background();
	await reviews.addRemark(PAGE, TEXT);
	const { remarks } = await reviews.addRemark(PAGE, DRAWN);
	const [text, area] = remarks.map((remark) => remark.id);

	const edited = await reviews.editRemark(PAGE, { comment: "Old price", id: text ?? "" });
	expect(edited.remarks.map((remark) => remark.comment)).toEqual(["Old price", "Cut off"]);
	const left = await reviews.deleteRemark(PAGE, { id: area ?? "" });
	expect(left.remarks).toHaveLength(1);
});

test("keeps each site's remarks apart", async () => {
	const { reviews } = background();
	await reviews.addRemark(PAGE, TEXT);
	expect((await reviews.review("https://docs.example/")).remarks).toEqual([]);
	expect((await reviews.review("http://shop.example/cart")).remarks).toEqual([]);
});

test("loses no remark when many are added at once", async () => {
	const { reviews } = background();
	await Promise.all(Array.from({ length: 50 }, () => reviews.addRemark(PAGE, TEXT)));
	const { remarks } = await reviews.review(PAGE);
	expect(new Set(remarks.map((remark) => remark.id)).size).toBe(50);
});

test("says when a remark is no longer there", async () => {
	const { reviews } = background();
	await expect(reviews.editRemark(PAGE, { comment: "x", id: "gone" })).rejects.toThrow(
		"already deleted or sent",
	);
	await expect(reviews.deleteRemark(PAGE, { id: "gone" })).rejects.toThrow(
		"already deleted or sent",
	);
});

test("a failed change doesn't block the next one", async () => {
	const { reviews } = background();
	const failed = reviews.deleteRemark(PAGE, { id: "gone" });
	const added = reviews.addRemark(PAGE, TEXT);
	await expect(failed).rejects.toThrow();
	expect((await added).remarks).toHaveLength(1);
});
