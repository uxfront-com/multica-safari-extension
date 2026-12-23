import { readFile } from "node:fs/promises";

import { expect, test } from "./extension.js";

const TOOLBAR = "multica-review";
const LOCAL = "http://localhost:4319/article.html";
const SECURE = "https://shop.example/article.html";

test.beforeEach(async ({ page }) => {
	const body = await readFile("test/pages/article.html", "utf8");
	await page.route("https://shop.example/**", (route) =>
		route.fulfill({
			body,
			contentType: "text/html",
			// The strictest policy a page can set for styles and scripts of its own.
			headers: { "Content-Security-Policy": "default-src 'none'" },
		}),
	);
});

for (const address of [LOCAL, SECURE]) {
	test(`turns on and off at ${address}, and leaves the page as it was`, async ({
		extension,
		page,
	}) => {
		await page.goto(address);
		const before = await page.content();

		await extension.clickButton();
		const toolbar = page.locator(TOOLBAR);
		await expect(toolbar).toBeVisible();
		await page.mouse.wheel(0, 600);
		const box = await toolbar.boundingBox();
		const viewport = page.viewportSize();
		expect((box?.y ?? 0) + (box?.height ?? 0)).toBe((viewport?.height ?? 0) - 16);

		await extension.clickButton();
		await expect(toolbar).toHaveCount(0);
		expect(await page.content()).toBe(before);

		await page.evaluate(() => scrollTo(0, 0));
		await page.locator("#offer").dblclick({ position: { x: 5, y: 5 } });
		expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe("Buy");
	});
}

test("takes the page's clicks as before, once off", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toBeVisible();
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toHaveCount(0);
	await page.locator("#buy").click();
	await expect(page.locator("#buy")).toHaveText("Bought");
});

test("comes back once after a reload", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await page.reload();
	await expect(page.locator(TOOLBAR)).toHaveCount(1);
});

test("the page can't reach inside the toolbar", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toBeVisible();
	expect(
		await page.evaluate(() => document.querySelector("multica-review")?.shadowRoot),
	).toBeNull();
});
