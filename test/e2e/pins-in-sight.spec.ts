import type { Page } from "@playwright/test";

import {
	PARTS,
	PHONE,
	boxOf,
	commentOnElement,
	expect,
	isUncovered,
	quoteWithKey,
	selectText,
	resize,
	test,
} from "./extension.js";

const pin = (page: Page, number: number) =>
	page.getByRole("button", { name: new RegExp(`^Remark ${number}: `) });
const editor = (page: Page) => page.getByRole("textbox", { name: "Edit your comment" });

test.beforeEach(async ({ extension, page }) => {
	await page.goto(PARTS);
	await extension.clickButton();
});

test("pins near the window's last corner stay inside it, and each opens its comment", async ({
	page,
}) => {
	await page.evaluate(() => {
		document.body.style.position = "relative";
		const link = Object.assign(document.createElement("a"), { href: "#", id: "top" });
		link.textContent = "Top";
		link.style.cssText = "position: absolute; right: 8px; bottom: 4px; font-size: 14px";
		document.body.append(link);
		scrollTo(0, document.body.scrollHeight);
	});
	const comments = ["One", "Two", "Three", "Four"];
	for (const comment of comments) {
		await commentOnElement(page, "#top", comment);
	}
	const { height, width } = page.viewportSize() ?? { height: 0, width: 0 };
	const corners = [];
	for (const [index, comment] of comments.entries()) {
		const box = await boxOf(page, `button.pin >> nth=${index}`);
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.y).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(width);
		expect(box.y + box.height).toBeLessThanOrEqual(height);
		corners.push(`${box.x} ${box.y}`);
		await pin(page, index + 1).click();
		await expect(editor(page)).toHaveValue(comment);
		await page.keyboard.press("Escape");
	}
	expect(new Set(corners).size).toBe(comments.length);
});

test("pins at the end of a page stay clear of the toolbar", async ({ page }) => {
	await page.evaluate(() => {
		document.body.style.position = "relative";
		const note = Object.assign(document.createElement("p"), { id: "note", textContent: "The end" });
		note.style.cssText = "position: absolute; left: 0; right: 0; bottom: 0; margin: 0";
		note.style.cssText += "height: 40px; padding-left: 50%; font-size: 14px";
		document.body.append(note);
		scrollTo(0, document.body.scrollHeight);
	});
	// Its first words are behind the toolbar, where only a selection reaches them.
	for (const [index, comment] of ["One", "Two"].entries()) {
		await selectText(page, "#note", "The end");
		await quoteWithKey(page);
		await page.keyboard.type(comment);
		await page.keyboard.press("Meta+Enter");
		await expect(page.locator(".composer")).toHaveCount(0);
		await pin(page, index + 1).click({ timeout: 2000 });
		await expect(editor(page)).toHaveValue(comment);
		await page.keyboard.press("Escape");
	}
});

test("several pins beside the toolbar at a phone's width stay clear of it, and each opens", async ({
	page,
}) => {
	await resize(page, PHONE);
	await page.evaluate(() => {
		document.body.style.position = "relative";
		const note = Object.assign(document.createElement("p"), { id: "note", textContent: "The end" });
		note.style.cssText = "position: absolute; left: 0; bottom: 0; margin: 0; padding-left: 40%";
		document.body.append(note);
		scrollTo(0, document.body.scrollHeight);
	});
	const comments = ["One", "Two", "Three", "Four", "Five"];
	for (const comment of comments) {
		await selectText(page, "#note", "The end");
		await quoteWithKey(page);
		await page.keyboard.type(comment);
		await page.keyboard.press("Meta+Enter");
		await expect(page.locator(".composer")).toHaveCount(0);
	}
	const toolbar = await boxOf(page, ".toolbar");
	for (const [index, comment] of comments.entries()) {
		const box = await boxOf(page, `button.pin >> nth=${index}`);
		expect(box.y + box.height).toBeLessThanOrEqual(toolbar.y);
		expect(await isUncovered(pin(page, index + 1)), comment).toBe(true);
		await pin(page, index + 1).click({ timeout: 2000 });
		await expect(editor(page)).toHaveValue(comment);
		await page.keyboard.press("Escape");
	}
});

test("a pin goes while its element is scrolled out of its own part of the page", async ({
	page,
}) => {
	await commentOnElement(page, "#pane div:first-child", "Not first");
	await page.locator("#pane").evaluate((pane) => {
		pane.scrollTop = 100;
	});
	await expect(pin(page, 1)).toHaveCount(0);
	await page.locator("#pane").evaluate((pane) => {
		pane.scrollTop = 0;
	});
	await expect(pin(page, 1)).toBeVisible();
});

test("a pin goes while its element is scrolled out of the window", async ({ page }) => {
	await commentOnElement(page, "#press", "Too small");
	await page.evaluate(() => scrollTo(0, 600));
	await expect(pin(page, 1)).toHaveCount(0);
	await page.evaluate(() => scrollTo(0, 0));
	await expect(pin(page, 1)).toBeVisible();
});

for (const position of ["absolute", "fixed"]) {
	test(`a pin stays when its ${position} element is outside a part that cuts off the rest`, async ({
		page,
	}) => {
		await page.evaluate((value) => {
			const part = document.createElement("div");
			part.style.cssText = "width: 40px; height: 20px; overflow: hidden";
			const badge = Object.assign(document.createElement("b"), { id: "badge", textContent: "New" });
			badge.style.cssText = `position: ${value}; left: 600px; top: 200px`;
			part.append(badge);
			document.body.append(part);
		}, position);
		await commentOnElement(page, "#badge", "Too loud");
		await expect(pin(page, 1)).toBeVisible();
	});
}
