import { busyRemarks, openBusyPage } from "./busy-page.js";
import {
	boxOf,
	commentOnText,
	expect,
	LOCAL,
	markedText,
	startCommentMode,
	test,
} from "./extension.js";

/** Counts each walk through the whole page, and each element whose visible text is read. */
const COUNTER = `{
	globalThis.counted = { reads: 0, walks: 0 };
	const { createTreeWalker, querySelectorAll } = Document.prototype;
	const { querySelectorAll: selectInside } = Element.prototype;
	const { get } = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "innerText");
	Document.prototype.createTreeWalker = function (...given) {
		counted.walks += 1;
		return createTreeWalker.apply(this, given);
	};
	Document.prototype.querySelectorAll = function (selector) {
		counted.walks += selector === "*" ? 1 : 0;
		return querySelectorAll.call(this, selector);
	};
	Element.prototype.querySelectorAll = function (selector) {
		counted.walks += selector === "*" ? 1 : 0;
		return selectInside.call(this, selector);
	};
	Object.defineProperty(HTMLElement.prototype, "innerText", {
		get() {
			counted.reads += 1;
			return get.call(this);
		},
	});
}`;

// The timer checks twice a second, so 10 seconds have 20 checks at most, however busy the Mac is.
for (const [presence, limit] of [
	["found", { reads: 0, walks: 0 }],
	["gone", { reads: 0, walks: 12 }],
	["alike", { reads: 15_000, walks: 12 }],
] as const) {
	test.describe(`with the remarks ${presence}`, () => {
		test.use({ stored: busyRemarks(presence) });

		test("looks through a busy page no more than it has to", async ({ extension, page }) => {
			await page.addInitScript({ content: COUNTER });
			await openBusyPage(page);
			await extension.clickButton();
			await expect(page.getByRole("region", { name: "Remarks" })).toBeVisible();
			await page.waitForTimeout(1000);
			await page.evaluate("Object.assign(counted, { reads: 0, walks: 0 })");
			await page.waitForTimeout(10_000);
			const counted = await page.evaluate<{ reads: number; walks: number }>("counted");
			expect.soft(counted.walks).toBeLessThanOrEqual(limit.walks);
			expect.soft(counted.reads).toBeLessThanOrEqual(limit.reads);
		});
	});
}

test.describe("when another page opened a remark of this one", () => {
	test.use({ stored: busyRemarks("gone") });

	test("looks for it at every check", async ({ extension, page }) => {
		await page.addInitScript({ content: COUNTER });
		await openBusyPage(page);
		await page.evaluate(() => toBackground({ id: "r0", type: "keepSelection" }));
		await extension.clickButton();
		await page.waitForTimeout(4500);
		// A search has 2 walks, one for texts and one for elements. With waits in between, there'd be 3 searches.
		const counted = await page.evaluate<{ walks: number }>("counted");
		expect(counted.walks).toBeGreaterThan(8);
	});
});

test("looks less often for what an open comment was about", async ({ extension, page }) => {
	await page.addInitScript({ content: COUNTER });
	await openBusyPage(page);
	await extension.clickButton();
	await startCommentMode(page);
	await page.locator("#p0").scrollIntoViewIfNeeded();
	const { x, y } = await boxOf(page, "#p0");
	await page.mouse.click(x + 5, y + 5);
	await expect(page.getByRole("textbox", { name: "Comment on the element" })).toBeFocused();
	await page.evaluate(() => document.querySelector("#p0")?.remove());
	await page.waitForTimeout(1000);
	await page.evaluate("Object.assign(counted, { reads: 0, walks: 0 })");
	await page.waitForTimeout(4000);
	// 8 checks at most, and a search on every fourth.
	const counted = await page.evaluate<{ walks: number }>("counted");
	expect(counted.walks).toBeGreaterThan(0);
	expect(counted.walks).toBeLessThanOrEqual(3);
});

test("moves a mark to the copy of its words that shows", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	const pin = page.getByRole("button", { name: "Remark 1: Wrong price" });
	await expect(pin).toBeVisible();
	await page.evaluate(() => {
		const offer = document.querySelector<HTMLElement>("#offer");
		const copy = offer?.cloneNode(true);
		if (offer && copy) {
			offer.after(copy);
			offer.hidden = true;
		}
	});
	await page.waitForTimeout(3000);
	await expect(pin).toBeVisible();
	expect((await markedText(page)).marks).toEqual(["2 for 1"]);
});
