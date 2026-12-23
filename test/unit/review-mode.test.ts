import { expect, test, vi } from "vitest";

import { createReviewMode } from "../../src/background/review-mode.js";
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

function reviewMode() {
	const inject = vi.fn(async () => {});
	const sendToTab = vi.fn(async () => {});
	return {
		inject,
		mode: createReviewMode({ inject, sendToTab, session: memoryStorage() }),
		sendToTab,
	};
}

test("turns on, then off", async () => {
	const { inject, mode, sendToTab } = reviewMode();
	await mode.toggle(CART);
	expect(inject).toHaveBeenCalledWith(7);
	await mode.toggle(CART);
	expect(sendToTab).toHaveBeenCalledWith(7, { type: "turnedOff" });
	await mode.pageLoaded(CART);
	expect(inject).toHaveBeenCalledTimes(1);
});

test("comes back after a reload and on another page of the site", async () => {
	const { inject, mode } = reviewMode();
	await mode.toggle(CART);
	await mode.pageLoaded(CART);
	await mode.pageLoaded(page("https://shop.example/checkout"));
	expect(inject).toHaveBeenCalledTimes(3);
});

test("ends when the tab leaves the site", async () => {
	const { inject, mode } = reviewMode();
	await mode.toggle(CART);
	await mode.pageLoaded(page("https://docs.example/"));
	await mode.pageLoaded(CART);
	expect(inject).toHaveBeenCalledTimes(1);
});

test("does nothing on a page that isn't on the web", async () => {
	const { inject, mode } = reviewMode();
	await mode.toggle(page("about:blank"));
	expect(inject).not.toHaveBeenCalled();
});

test("turns off when the page can't be told", async () => {
	const { inject, mode, sendToTab } = reviewMode();
	sendToTab.mockRejectedValue(new Error("Could not establish connection"));
	await mode.toggle(CART);
	await mode.toggle(CART);
	await mode.pageLoaded(CART);
	expect(inject).toHaveBeenCalledTimes(1);
});

test("stays off when the script can't be added", async () => {
	const { inject, mode } = reviewMode();
	inject.mockRejectedValueOnce(new Error("No access"));
	await expect(mode.toggle(CART)).rejects.toThrow("No access");
	await mode.pageLoaded(CART);
	expect(inject).toHaveBeenCalledTimes(1);
});
