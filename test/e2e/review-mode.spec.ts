import {
	LOCAL,
	SECURE,
	commentOnArea,
	commentOnText,
	expect,
	markedText,
	serveSecurely,
	test,
} from "./extension.js";

const TOOLBAR = "multica-review";

test.beforeEach(({ page }) => serveSecurely(page));

for (const address of [LOCAL, SECURE]) {
	test(`turns on and off at ${address}, and leaves the page as it was`, async ({
		extension,
		page,
	}) => {
		await page.goto(address);
		const before = await page.content();

		await extension.clickButton();
		const toolbar = page.getByRole("toolbar", { name: "Multica Review" });
		await expect(toolbar).toBeVisible();
		await commentOnText(page, "2 for 1", "Wrong price");
		await commentOnArea(page, { height: 60, width: 90, x: 30, y: 200 }, "Empty");
		await page.mouse.wheel(0, 600);
		const box = await toolbar.boundingBox();
		const viewport = page.viewportSize();
		expect((box?.y ?? 0) + (box?.height ?? 0)).toBe((viewport?.height ?? 0) - 16);

		await extension.clickButton();
		await expect(toolbar).toHaveCount(0);
		expect(await page.content()).toBe(before);
		expect(await markedText(page)).toEqual({ current: [], marks: [] });
		expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(0);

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

test.describe("as it ships", () => {
	test.use({ rootIsClosed: true });

	test("the page can't reach inside the interface", async ({ extension, page }) => {
		await page.goto(LOCAL);
		await extension.clickButton();
		await expect(page.locator(TOOLBAR)).toBeVisible();
		expect(
			await page.evaluate(() => document.querySelector("multica-review")?.shadowRoot),
		).toBeNull();
	});
});

test("adds no second toolbar when Safari reports the page loaded again", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toHaveCount(1);
	await extension.reportLoaded();
	expect(await page.locator(TOOLBAR).count()).toBe(1);
});

test("turns on again after it was turned off", async ({ extension, page }) => {
	await page.goto(LOCAL);
	for (const count of [1, 0, 1, 0]) {
		await extension.clickButton();
		await expect(page.locator(TOOLBAR)).toHaveCount(count);
	}
});

test("turns off from the page, and stays off after a reload", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toBeVisible();
	await page.getByRole("button", { name: "Turn off review mode" }).click();
	await expect(page.locator(TOOLBAR)).toHaveCount(0);
	await page.reload();
	await extension.reportLoaded();
	await expect(page.locator(TOOLBAR)).toHaveCount(0);
});

test("forgets a closed tab, so its id starts with review mode off", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toBeVisible();
	await extension.reportClosed();
	await page.reload();
	await extension.reportLoaded();
	await expect(page.locator(TOOLBAR)).toHaveCount(0);
});

test("comes back when the page replaces everything it holds", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toBeVisible();
	await page.evaluate(() => {
		document.documentElement.replaceChildren(document.createElement("body"));
	});
	await expect(page.locator(TOOLBAR)).toBeVisible();
	await extension.clickButton();
	await expect(page.locator(TOOLBAR)).toHaveCount(0);
	await page.waitForTimeout(700);
	await expect(page.locator(TOOLBAR)).toHaveCount(0);
});
