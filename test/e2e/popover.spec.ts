import type { Page } from "@playwright/test";

import { boxOf, cover, drag, expect, isUncovered, reviewOf, test } from "./extension.js";
import { pixelsOf } from "./pixels.js";

const MENU = `<body style="margin: 0; background: #fff">
	<button id="open" popovertarget="menu">Menu</button>
	<div id="menu" popover style="width: 600px; height: 400px; border: 0">
		<button id="item" style="border: 0; background: #fff">Item</button>
		<p id="words">Words in a menu</p>
	</div>
	<div id="offer" popover="manual" style="width: 900px; height: 600px">An offer</div>
</body>`;
/** The blue of the outline, as `pixelsOf` names it. */
const PENCIL = "11,110,143";

const comment = (page: Page) => page.getByRole("textbox", { name: /^Comment on/ });
const isOpen = (page: Page, popover: string) =>
	page.locator(popover).evaluate((element) => element.matches(":popover-open"));

test.beforeEach(async ({ extension, page }) => {
	await page.route("https://odd.example/**", (route) =>
		route.fulfill({ body: MENU, contentType: "text/html" }),
	);
	await page.goto("https://odd.example/");
	await extension.clickButton();
	await page.locator("#open").click();
	await page.keyboard.press("Alt+KeyC");
	await expect(cover(page)).toBeFocused();
});

test("a click in an open popover comments on what it's on", async ({ page }) => {
	const item = await boxOf(page, "#item");
	await page.mouse.move(item.x + 5, item.y + 5);
	const clip = { height: item.height + 8, width: item.width + 8, x: item.x - 4, y: item.y - 4 };
	const outlined = await page.screenshot({ clip });
	expect((await pixelsOf(page, outlined.toString("base64"))).colors).toContain(PENCIL);

	await page.mouse.click(item.x + 5, item.y + 5);
	await expect(comment(page)).toBeFocused();
	expect(await isUncovered(comment(page))).toBe(true);
	await comment(page).fill("Too vague");
	await page.keyboard.press("Meta+Enter");
	await expect(comment(page)).toHaveCount(0);
	expect(await isOpen(page, "#menu")).toBe(true);
	expect((await reviewOf(page)).remarks).toMatchObject([{ kind: "element", selector: "#item" }]);
	expect(await isUncovered(page.locator("button.pin"))).toBe(true);
});

test("a drag over text in an open popover quotes it", async ({ page }) => {
	const { height, width, x, y } = await boxOf(page, "#words");
	const middle = y + height / 2;
	await drag(page, { x: x + 2, y: middle }, { x: x + width - 2, y: middle });
	await expect(page.getByRole("textbox", { name: "Comment on the selected text" })).toBeFocused();
	expect(await isOpen(page, "#menu")).toBe(true);
	await expect(page.locator("blockquote")).toHaveText("Words in a menu");
});

test("a pin in a menu goes when Save closes the menu, and is back with it", async ({ page }) => {
	await page.locator("#item").click({ force: true });
	await comment(page).fill("Too vague");
	await page.getByRole("button", { name: "Save" }).click();
	await expect(comment(page)).toHaveCount(0);
	expect(await isOpen(page, "#menu")).toBe(false);
	await expect(page.locator("button.pin")).toBeHidden();
	// An outline of nothing would still show its border, at the corner of the window.
	await expect(page.locator(".outline")).toHaveAttribute("hidden", "");
	await page.keyboard.press("Escape");
	await page.locator("#open").click();
	await expect(page.locator("button.pin")).toBeVisible();
	expect(await isUncovered(page.locator("button.pin"))).toBe(true);
});

test("a popover that opens later goes under an open comment", async ({ page }) => {
	await page.locator("#item").click({ force: true });
	await comment(page).fill("Too vague");
	await page.locator("#offer").evaluate((offer: HTMLElement) => offer.showPopover());
	await expect.poll(() => isUncovered(comment(page))).toBe(true);
	await expect(comment(page)).toBeFocused();
	await expect(comment(page)).toHaveValue("Too vague");
});
