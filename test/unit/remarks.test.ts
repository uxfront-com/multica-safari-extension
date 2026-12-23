import { expect, test } from "vitest";

import { background, PAGE, QUOTE } from "../support/background.js";

test("keeps text and area remarks after the script restarts", async () => {
	const app = background();
	await app.reviews.addText(PAGE, QUOTE);
	await app.reviews.addArea(PAGE, { comment: "Cut off", pngBase64: "iVBORw0" });

	const { reviews } = app.restart();
	const { remarks, send } = await reviews.page(PAGE);
	expect(remarks).toMatchObject([
		{ ...QUOTE, kind: "text" },
		{ comment: "Cut off", kind: "area" },
	]);
	expect(send).toEqual({ phase: "idle" });
	expect(await reviews.image({ id: remarks[1]?.id ?? "" })).toBe("iVBORw0");
});

test("edits one remark, and deletes one with its screenshot", async () => {
	const { reviews } = background();
	await reviews.addText(PAGE, QUOTE);
	const { remarks } = await reviews.addArea(PAGE, { comment: "Cut off", pngBase64: "iVBORw0" });
	const [text, area] = remarks.map((remark) => remark.id);

	const edited = await reviews.editRemark(PAGE, { comment: "Old price", id: text ?? "" });
	expect(edited.remarks.map((remark) => remark.comment)).toEqual(["Old price", "Cut off"]);
	const left = await reviews.deleteRemark(PAGE, { id: area ?? "" });
	expect(left.remarks).toHaveLength(1);
	await expect(reviews.image({ id: area ?? "" })).rejects.toThrow("missing");
});

test("keeps each page's remarks apart", async () => {
	const { reviews } = background();
	await reviews.addText(PAGE, QUOTE);
	expect((await reviews.page("https://shop.example/")).remarks).toEqual([]);
});

test("loses no remark when many are added at once", async () => {
	const { reviews } = background();
	await Promise.all(Array.from({ length: 50 }, () => reviews.addText(PAGE, QUOTE)));
	const { remarks } = await reviews.page(PAGE);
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
	const added = reviews.addText(PAGE, QUOTE);
	await expect(failed).rejects.toThrow();
	expect((await added).remarks).toHaveLength(1);
});
