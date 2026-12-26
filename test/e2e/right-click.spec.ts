import { LOCAL, commentToggle, cover, drawArea, expect, selectText, test } from "./extension.js";

const FIELD = { name: "Comment on the selected text" };

test.beforeEach(async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.reportLoaded();
});

test("turns review mode on and opens a comment on the selected text", async ({
	extension,
	page,
}) => {
	await selectText(page, "#offer", "2 for 1");
	await extension.chooseMenuItem("2 for 1");
	await expect(page.getByRole("textbox", FIELD)).toBeFocused();
	await page.keyboard.type("Wrong price");
	await page.keyboard.press("Meta+Enter");
	await expect(page.getByRole("button", { name: "Remarks 1" })).toBeFocused();
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await expect(page.getByRole("listitem").first()).toContainText("2 for 1");
});

test("comments on the selection with review mode on, also when the page never hears the button go up", async ({
	extension,
	page,
}) => {
	await extension.clickButton();
	await selectText(page, "#offer", "Sunday");
	// The menu opens on the press, and takes the rest of the click.
	const { x, y } = await page.evaluate(() => {
		const { left, top } = getSelection()?.getRangeAt(0).getBoundingClientRect() ?? new DOMRect();
		return { x: left + 5, y: top + 5 };
	});
	await page.mouse.move(x, y);
	await page.mouse.down({ button: "right" });
	await extension.chooseMenuItem("Sunday");
	await expect(page.locator("blockquote")).toHaveText("Sunday");
	expect(await page.locator("multica-review").count()).toBe(1);
});

test("starts comment mode when nothing is known, and one click finishes it", async ({
	extension,
	page,
}) => {
	await extension.chooseMenuItem();
	await expect(cover(page)).toBeFocused();
	await page.locator("#buy").click({ force: true });
	await expect(page.locator(".about")).toHaveText("button “Buy”");
});

test("one selected word can be the browser's choice, so its element is pinned", async ({
	extension,
	page,
}) => {
	await selectText(page, "#offer", "Sunday");
	await extension.chooseMenuItem("Sunday");
	await expect(page.locator(".about")).toHaveText("paragraph “Buy 2 for 1 until Sunday.”");
});

test("with review mode on, comments on the element that was right-clicked", async ({
	extension,
	page,
}) => {
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.locator("#buy").click({ button: "right" });
	await extension.chooseMenuItem();
	await expect(page.locator(".about")).toHaveText("button “Buy”");
	await expect(page.locator("#buy")).toHaveText("Buy");
});

test("keeps a comment that isn't saved", async ({ extension, page }) => {
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await extension.chooseMenuItem("2 for 1");
	await expect(page.getByRole("textbox", FIELD)).toBeFocused();
	await page.keyboard.type("Half");
	await selectText(page, "#offer", "Sunday");
	await extension.chooseMenuItem("Sunday");
	await expect(page.getByRole("textbox")).toHaveCount(1);
	await expect(page.getByRole("textbox", FIELD)).toHaveValue("Half");
	await expect(page.locator("blockquote")).toHaveText("2 for 1");
});

test("goes on from comment mode", async ({ extension, page }) => {
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await commentToggle(page).click();
	await extension.chooseMenuItem("2 for 1");
	await expect(page.getByRole("textbox", FIELD)).toBeVisible();
	await page.keyboard.press("Escape");
	await drawArea(page, { height: 60, width: 90, x: 30, y: 200 });
	await expect(page.getByRole("textbox", { name: "Comment on the area" })).toBeVisible();
});
