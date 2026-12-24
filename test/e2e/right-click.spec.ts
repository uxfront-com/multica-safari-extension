import { drawArea, expect, LOCAL, selectText, test } from "./extension.js";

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
	await page.locator("#offer").dispatchEvent("pointerdown", { button: 2 });
	await extension.chooseMenuItem("Sunday");
	await expect(page.locator("blockquote")).toHaveText("Sunday");
	expect(await page.locator("multica-review").count()).toBe(1);
});

test("says what to do when nothing is selected", async ({ extension, page }) => {
	await extension.chooseMenuItem();
	await expect(page.getByRole("alert").filter({ visible: true })).toContainText(
		"Select the text you want to comment on",
	);
	await expect(page.getByRole("textbox")).toHaveCount(0);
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

test("leaves the drawing of an area", async ({ extension, page }) => {
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.getByRole("button", { name: "Comment on an area" }).click();
	await extension.chooseMenuItem("2 for 1");
	await expect(page.getByRole("application")).toHaveCount(0);
	await expect(page.getByRole("textbox", FIELD)).toBeVisible();
	await page.keyboard.press("Escape");
	await drawArea(page, { height: 60, width: 90, x: 30, y: 200 });
	await expect(page.getByRole("textbox", { name: "Comment on the area" })).toBeVisible();
});
