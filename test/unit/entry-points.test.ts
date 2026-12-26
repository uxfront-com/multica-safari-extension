import { expect, test, vi } from "vitest";
import type { Menus } from "webextension-polyfill";

import { createEntryPoints } from "../../src/background/entry-points.js";
import { createReviewMode } from "../../src/background/review-mode.js";
import manifest from "../../src/manifest.json" with { type: "json" };
import { memoryStorage } from "../support/memory-storage.js";

const page = (url: string) => ({
	active: true,
	highlighted: true,
	id: 7,
	incognito: false,
	index: 0,
	pinned: false,
	url,
});
const CART = page("https://shop.example/cart");

/** The menu item over the real review mode. `calls` holds what reached the tab, in order. */
function entryPoints() {
	const calls: Array<unknown> = [];
	const inject = vi.fn(async (tabId: number) => {
		calls.push(["inject", tabId]);
	});
	const sendToTab = async (tabId: number, message: unknown) => {
		calls.push([tabId, message]);
	};
	const items: Array<Menus.CreateCreatePropertiesType> = [];
	const mode = createReviewMode({ inject, sendToTab, session: memoryStorage() });
	const entries = createEntryPoints({
		createItem: async (item) => {
			items.push(item);
		},
		sendToTab,
		turnOn: mode.turnOn,
	});
	return { calls, entries, inject, items, mode };
}

test("the manifest gives Safari's button the shortcut ⌃⇧R", () => {
	expect(manifest.commands).toEqual({
		_execute_action: {
			description: "Turn review mode on or off",
			suggested_key: { default: "MacCtrl+Shift+R" },
		},
	});
	expect(manifest.permissions).toContain("contextMenus");
});

test("offers one item, on web pages only, and not on tabs or the extension's button", async () => {
	const { entries, items } = entryPoints();
	await entries.addItem();
	expect(items).toHaveLength(1);
	expect(items[0]).toMatchObject({
		documentUrlPatterns: ["http://*/*", "https://*/*"],
		title: "Comment on this",
	});
	expect(items[0]?.contexts).toContain("page");
	for (const context of ["all", "action", "tab"]) {
		expect(items[0]?.contexts).not.toContain(context);
	}
});

test("the item turns review mode on, then asks for a comment", async () => {
	const { calls, entries, mode } = entryPoints();
	await entries.itemClicked({ selectionText: "2 for 1" }, CART);
	expect(calls).toEqual([
		["inject", 7],
		[7, { selectionText: "2 for 1", type: "commentOnThis" }],
	]);
	// It's really on: the button now turns it off.
	await mode.toggle(CART);
	expect(calls.at(-1)).toEqual([7, { type: "turnedOff" }]);
});

test("the item leaves review mode on when it was on", async () => {
	const { calls, entries, mode } = entryPoints();
	await mode.toggle(CART);
	await entries.itemClicked({}, CART);
	expect(calls.at(-1)).toMatchObject([7, { type: "commentOnThis" }]);
	expect(calls).not.toContainEqual([7, { type: "turnedOff" }]);
});

test("the item does nothing without a tab, or on a page that isn't on the web", async () => {
	const { calls, entries } = entryPoints();
	await entries.itemClicked({}, undefined);
	await entries.itemClicked({}, page("about:blank"));
	expect(calls).toEqual([]);
});

test("asks for no comment when the script can't be added", async () => {
	const { calls, entries, inject } = entryPoints();
	inject.mockRejectedValueOnce(new Error("No access"));
	await expect(entries.itemClicked({}, CART)).rejects.toThrow("No access");
	expect(calls).toEqual([]);
});
