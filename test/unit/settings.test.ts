import { expect, test } from "vitest";

import { createDrafts, createSelections } from "../../src/background/store.js";
import type { Draft } from "../../src/shared/messages.js";
import { background, OTHER_PAGE, PAGE, TEXT } from "../support/background.js";
import { memoryStorage } from "../support/memory-storage.js";

const SHOP = "https://shop.example";
const DOCS = "https://docs.example";
const FIRST = { isFolded: true, letterKeys: true, side: "right", toolbar: "center" };

test("a new site starts with the panel folded on the right, and the letters on", async () => {
	expect(await background().store.settings(SHOP)).toEqual(FIRST);
});

test("keeps the places for each site, and the letters for every site", async () => {
	const app = background();
	const saved = await app.store.saveSettings(SHOP, { letterKeys: false, side: "left" });
	expect(saved).toEqual({ ...FIRST, letterKeys: false, side: "left" });
	const { store } = app.restart();
	expect(await store.settings(SHOP)).toEqual(saved);
	expect(await store.settings(DOCS)).toEqual({ ...FIRST, letterKeys: false });
});

test("changes made at once don't undo each other", async () => {
	const { store } = background();
	await Promise.all([
		store.saveSettings(SHOP, { side: "left" }),
		store.saveSettings(SHOP, { isFolded: false }),
		store.saveSettings(SHOP, { toolbar: "right" }),
	]);
	expect(await store.settings(SHOP)).toEqual({
		isFolded: false,
		letterKeys: true,
		side: "left",
		toolbar: "right",
	});
});

test("keeps each page's unsaved text, with the remark an edit is of, until it's removed", async () => {
	const drafts = createDrafts(memoryStorage());
	const added: Draft = { comment: "Half", subject: TEXT.subject };
	const edit: Draft = { ...added, comment: "Half an edit", remarkId: "id-1" };
	expect(await drafts.draft(PAGE)).toBeNull();
	await drafts.keepDraft(PAGE, added);
	await drafts.keepDraft(OTHER_PAGE, edit);
	expect(await drafts.draft(PAGE)).toEqual(added);
	expect(await drafts.draft(OTHER_PAGE)).toEqual(edit);
	await drafts.keepDraft(PAGE, null);
	expect(await drafts.draft(PAGE)).toBeNull();
	expect(await drafts.draft(OTHER_PAGE)).toEqual(edit);
});

test("gives each tab the remark it's on its way to, once", async () => {
	const selections = createSelections(memoryStorage());
	await selections.keepSelection(1, "id-1");
	await selections.keepSelection(2, "id-2");
	expect(await selections.takeSelection(1)).toBe("id-1");
	expect(await selections.takeSelection(1)).toBeNull();
	expect(await selections.takeSelection(2)).toBe("id-2");
});
