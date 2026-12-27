import {
	LOCAL,
	commentOnArea,
	commentOnText,
	expect,
	interceptAnswers,
	markedText,
	quoteWithKey,
	selectText,
	test,
} from "./extension.js";

test("edits, deletes, and lists what's left after a reload", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await commentOnText(page, "Sunday", "Which one?");
	await commentOnArea(page, { height: 60, width: 90, x: 30, y: 200 }, "Too empty");
	await page.getByRole("button", { name: "Remarks 3" }).click();

	await page.getByRole("button", { name: "Edit remark 1" }).click();
	const field = page.getByRole("textbox", { name: "Edit your comment" });
	await expect(field).toHaveValue("Wrong price");
	await field.fill("It's 3 for 2 now");
	await page.getByRole("button", { name: "Save" }).click();
	await expect(field).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Edit remark 1" })).toBeFocused();
	await page.getByRole("button", { name: "Delete remark 2" }).click();
	await expect(page.getByRole("button", { name: "Remarks 2" })).toBeVisible();

	await page.reload();
	const items = page.getByRole("region", { name: "Remarks" }).getByRole("listitem");
	await expect(items).toHaveCount(2);
	await expect(items.nth(0)).toContainText("It's 3 for 2 now");
	await expect(items.nth(1)).toContainText("Too empty");
	await expect(items.nth(1).getByRole("img")).toHaveJSProperty("width", 180);
	expect((await markedText(page)).marks).toEqual(["2 for 1"]);
	await expect(page.locator("button.pin")).toHaveText(["1", "2"]);
});

test("Escape leaves a comment as it was, and keeps the sidebar open", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await page.getByRole("button", { name: "Edit remark 1" }).click();
	await page.keyboard.type(" or not");
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "Discard" }).click();
	const sidebar = page.getByRole("region", { name: "Remarks" });
	await expect(sidebar.getByText("Wrong price", { exact: true })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(sidebar).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Remarks 1" })).toBeFocused();
});

test("deleting from the keyboard keeps the focus in the sidebar", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await page.getByRole("button", { name: "Delete remark 1" }).focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	await expect(page.getByRole("region", { name: "Remarks" })).toBeFocused();
});

test("an answer about the page before leaves the new page's list alone", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "First");
	await commentOnText(page, "Sunday", "Second");
	await page.getByRole("button", { name: "Remarks 2" }).click();
	await interceptAnswers(page, "deleteRemark", { delay: 1500 });
	await page.getByRole("button", { name: "Delete remark 1" }).click();
	await page.evaluate(() => history.pushState({}, "", "/other"));
	await expect(page.locator("button.pin")).toHaveCount(0);
	await commentOnText(page, "until", "On the new page");
	await page.waitForTimeout(1500);
	const here = page.getByRole("group", { name: "This page" });
	await expect(here.locator(".comment")).toHaveText(["On the new page"]);
	await expect(page.locator(".comment")).toHaveText(["On the new page", "Second"]);
});

test("a save that ends on the app's next page leaves the comment open there", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await interceptAnswers(page, "addRemark", { delay: 1500 });
	await selectText(page, "#offer", "2 for 1");
	await quoteWithKey(page);
	await page.keyboard.type("On the first page");
	await page.keyboard.press("Meta+Enter");
	await page.evaluate(() => history.pushState({}, "", "/other"));
	await expect(page.getByRole("textbox")).toHaveCount(0);
	await selectText(page, "#offer", "until");
	await quoteWithKey(page);
	await page.keyboard.type("Half a comm");
	await page.waitForTimeout(1500);
	await expect(page.getByRole("textbox")).toHaveValue("Half a comm");
	await expect(page.getByRole("textbox")).toBeFocused();
});
