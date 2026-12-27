import type { Page } from "@playwright/test";

import {
	PARTS,
	boxOf,
	commentToggle,
	cover,
	drag,
	expect,
	markedText,
	reviewOf,
	selectText,
	startCommentMode,
	test,
} from "./extension.js";

const outline = (page: Page) => page.locator(".outline");
const field = (page: Page, about: string) =>
	page.getByRole("textbox", { name: `Comment on the ${about}` });

test.beforeEach(async ({ extension, page }) => {
	await page.goto(PARTS);
	await extension.clickButton();
	await expect(commentToggle(page)).toHaveAttribute("aria-keyshortcuts", "C Alt+C");
});

test("C and the toolbar's button start it, and each leaves it, as Escape does", async ({
	page,
}) => {
	await expect(page.getByRole("button", { name: "Comment on an area" })).toHaveCount(0);
	const start = [() => page.keyboard.press("c"), () => commentToggle(page).click()];
	const leave = [...start, () => page.keyboard.press("Escape")];
	for (const enter of start) {
		for (const exit of leave) {
			await enter();
			await expect(cover(page)).toBeVisible();
			await expect(commentToggle(page)).toHaveAttribute("aria-pressed", "true");
			await exit();
			await expect(cover(page)).toHaveCount(0);
			await expect(commentToggle(page)).toHaveAttribute("aria-pressed", "false");
		}
	}
});

test("outlines the element under the pointer, before it moves too", async ({ page }) => {
	const button = await boxOf(page, "#press");
	await page.mouse.move(button.x + 5, button.y + 3);
	await page.keyboard.press("c");
	expect(await outline(page).boundingBox()).toEqual(button);
	const link = await boxOf(page, "#link");
	await page.mouse.move(link.x + 5, link.y + 5);
	expect(await outline(page).boundingBox()).toEqual(link);
	await page.getByRole("toolbar").hover();
	await expect(outline(page)).toBeHidden();
	// The page is checked twice a second, and that can't bring it back.
	await page.waitForTimeout(700);
	await expect(outline(page)).toBeHidden();
});

test("outlines nothing beside an open comment, until the pointer moves on", async ({ page }) => {
	await startCommentMode(page);
	const button = await boxOf(page, "#press");
	await page.mouse.click(button.x + 5, button.y + 3);
	await expect(field(page, "element")).toBeFocused();
	await expect(outline(page)).toBeHidden();
	const link = await boxOf(page, "#link");
	await page.mouse.move(link.x + 5, link.y + 5);
	await expect(outline(page)).toBeVisible();
	await page.keyboard.type("Too small");
	expect(await outline(page).isVisible()).toBe(false);
	await page.keyboard.press("Meta+Enter");
	await expect(cover(page)).toBeFocused();
	await expect(outline(page)).toBeVisible();
});

test("a click pins the element, and the mode stays on for the next one", async ({ page }) => {
	await startCommentMode(page);
	for (const [selector, comment] of [
		["#press", "Too small"],
		["#field", "Which name?"],
	] as const) {
		const { x, y } = await boxOf(page, selector);
		await page.mouse.click(x + 5, y + 5);
		await expect(field(page, "element")).toBeFocused();
		await page.keyboard.type(comment);
		await page.keyboard.press("Meta+Enter");
		await expect(cover(page)).toBeFocused();
	}
	expect((await reviewOf(page)).remarks).toMatchObject([
		{
			comment: "Too small",
			kind: "element",
			picture: "whole",
			role: "button",
			selector: "#press",
			text: "Add to cart",
		},
		{ comment: "Which name?", role: "textbox", selector: "#field", text: "Your name" },
	]);
});

test("a drag from text quotes it, and the pointer says so", async ({ page }) => {
	await startCommentMode(page);
	const { height, width, x, y } = await boxOf(page, "#link");
	const middle = y + height / 2;
	await page.mouse.move(x + 2, middle);
	await expect(cover(page)).toHaveCSS("cursor", "text");
	await page.keyboard.down("Shift");
	await expect(cover(page)).toHaveCSS("cursor", "crosshair");
	await page.keyboard.up("Shift");
	await expect(cover(page)).toHaveCSS("cursor", "text");

	await page.mouse.down();
	await page.mouse.move(x + width - 1, middle, { steps: 4 });
	expect((await markedText(page)).current).toEqual(["Read the terms"]);
	// A page that changes meanwhile leaves the text marked.
	await page.evaluate(() => document.body.append("More"));
	await page.waitForTimeout(700);
	expect((await markedText(page)).current).toEqual(["Read the terms"]);
	await page.mouse.up();
	await expect(field(page, "selected text")).toBeFocused();
	await expect(page.locator("blockquote")).toHaveText("Read the terms");
	expect(page.url()).toBe(PARTS);
});

test("a quote can be dragged backwards", async ({ page }) => {
	await startCommentMode(page);
	const { height, width, x, y } = await boxOf(page, "#link");
	await drag(page, { x: x + width - 1, y: y + height / 2 }, { x: x + 1, y: y + height / 2 });
	await expect(page.locator("blockquote")).toHaveText("Read the terms");
});

test("a drag from anywhere else marks an area, and Shift does from text too", async ({ page }) => {
	await startCommentMode(page);
	await page.mouse.move(20, 20);
	await expect(cover(page)).toHaveCSS("cursor", "crosshair");
	await drag(page, { x: 20, y: 20 }, { x: 220, y: 120 });
	await expect(field(page, "area")).toBeFocused();
	await page.keyboard.press("Escape");

	const { x, y } = await boxOf(page, "#link");
	await page.keyboard.down("Shift");
	await drag(page, { x: x + 2, y: y + 10 }, { x: x + 102, y: y + 60 });
	await page.keyboard.up("Shift");
	await expect(field(page, "area")).toBeFocused();
});

test("with text selected, C quotes it", async ({ page }) => {
	await selectText(page, "#link", "terms");
	await page.keyboard.press("c");
	await expect(page.locator("blockquote")).toHaveText("terms");
	await expect(cover(page)).toHaveCount(0);
});

test("works from the keyboard: the arrow keys choose, Return pins, Shift draws", async ({
	page,
}) => {
	await page.locator("#link").focus();
	await page.keyboard.press("c");
	await page.keyboard.press("ArrowRight");
	await expect(page.getByRole("status")).toHaveText("button “Add to cart”");
	expect(await outline(page).boundingBox()).toEqual(await boxOf(page, "#press"));
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("ArrowDown");
	await expect(page.getByRole("status")).toHaveText("link “Read the terms”");
	await page.keyboard.press("Enter");
	await expect(field(page, "element")).toBeFocused();
	await expect(page.locator(".about")).toHaveText("link “Read the terms”");
	await page.keyboard.press("Escape");
	await expect(cover(page)).toBeFocused();

	await page.keyboard.press("Shift+ArrowDown");
	await page.keyboard.press("Shift+ArrowDown");
	await expect(page.getByRole("status")).toHaveText(/^320 by 210 pixels/);
	await page.keyboard.press("Enter");
	await expect(field(page, "area")).toBeFocused();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await expect(page.locator("#link")).toBeFocused();
});

test("the wheel scrolls the part of the page under the pointer, and the window", async ({
	page,
}) => {
	await startCommentMode(page);
	const { x, y } = await boxOf(page, "#pane");
	await page.mouse.move(x + 30, y + 30);
	await page.mouse.wheel(0, 60);
	const scrolled = () => page.locator("#pane").evaluate((pane) => pane.scrollTop);
	await expect.poll(scrolled).toBe(60);
	expect(await page.evaluate(() => scrollY)).toBe(0);
	// The second row is where the first was.
	await expect
		.poll(async () => (await outline(page).boundingBox())?.y)
		.toBe((await boxOf(page, "#pane div:nth-child(2)")).y);
	await page.mouse.move(700, 300);
	await page.mouse.wheel(0, 200);
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(200);
	expect(await scrolled()).toBe(60);
});

test("a click goes back to a comment that isn't saved", async ({ page }) => {
	await startCommentMode(page);
	const press = await boxOf(page, "#press");
	await page.mouse.click(press.x + 5, press.y + 5);
	await expect(field(page, "element")).toBeFocused();
	await page.keyboard.type("Half");
	await page.mouse.click(700, 500);
	await expect(field(page, "element")).toHaveValue("Half");
	await expect(field(page, "element")).toBeFocused();
	await drag(page, { x: 700, y: 400 }, { x: 800, y: 500 });
	await expect(field(page, "element")).toBeFocused();
	expect(await page.getByRole("textbox", { name: /^Comment on/ }).count()).toBe(1);
});

test("an empty comment gives way to the next click, and a double click is one comment", async ({
	page,
}) => {
	await startCommentMode(page);
	const link = await boxOf(page, "#link");
	await page.mouse.click(link.x + 5, link.y + 5);
	await expect(page.locator(".about")).toHaveText("link “Read the terms”");
	const press = await boxOf(page, "#press");
	await page.mouse.dblclick(press.x + 5, press.y + 5);
	await expect(page.locator(".about")).toHaveText("button “Add to cart”");
	await expect(page.locator("#press")).toHaveText("Add to cart");
	expect(page.url()).toBe(PARTS);
});

test("a click on a drawing comments on all of it, and not on one of its shapes", async ({
	page,
}) => {
	await page.evaluate(() => {
		document.body.insertAdjacentHTML(
			"afterbegin",
			'<svg id="drawing" width="80" height="80"><rect width="80" height="80" /></svg>',
		);
	});
	await startCommentMode(page);
	const { x, y } = await boxOf(page, "#drawing");
	await page.mouse.click(x + 40, y + 40);
	await field(page, "element").fill("Too square");
	await page.keyboard.press("Meta+Enter");
	await expect(field(page, "element")).toHaveCount(0);
	expect((await reviewOf(page)).remarks).toMatchObject([{ selector: "#drawing" }]);
});

test("a click with Control is a right-click, and comments on nothing", async ({ page }) => {
	await startCommentMode(page);
	const { x, y } = await boxOf(page, "#press");
	await page.keyboard.down("Control");
	await page.mouse.click(x + 5, y + 5);
	await page.keyboard.up("Control");
	await page.waitForTimeout(300);
	await expect(page.getByRole("textbox", { name: /^Comment on/ })).toHaveCount(0);
});
