import { RECORDS } from "../support/records-5501e4c.js";
import { expect, serveSecurely, test } from "./extension.js";

const CART = "https://shop.example/cart";

test.use({ stored: RECORDS });

test.beforeEach(async ({ page }) => {
	await serveSecurely(page);
});

test("the remarks of the version before are listed after the update, and Retry sends them", async ({
	extension,
	page,
}) => {
	await page.goto(CART);
	await extension.clickButton();
	await page.getByRole("button", { name: "Remarks 4" }).click();
	const items = page.getByRole("region", { name: "Remarks" }).getByRole("listitem");
	await expect(items.nth(0)).toContainText("Wrong price");
	await expect(items.nth(1)).toContainText("Cut off");

	await page.getByRole("button", { exact: true, name: "Change" }).click();
	const panel = page.getByRole("region", { name: "Send" });
	await expect(
		panel.getByRole("list", { name: "Locked remarks" }).getByRole("listitem"),
	).toHaveText(["Wrong price", "Cut off", "Typo"]);
	await panel.getByRole("button", { name: "Retry" }).click();
	await expect(panel.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();
	expect(extension.multica.held.size).toBe(2);
	// The site's choice is still selected, for the remark that was left.
	await expect(panel.getByRole("button", { name: "Send 1 remark" })).toBeEnabled();
});

test.describe("when the storage is full", () => {
	test.use({ storageIsFull: true });

	test("says why the older remarks aren't there", async ({ extension, page }) => {
		await page.goto(CART);
		await extension.clickButton();
		await expect(page.getByRole("alert").filter({ visible: true })).toHaveText(
			"Your remarks from before the update couldn't be moved (The quota was exceeded). They're still saved, and the extension tries again the next time it starts.",
		);
		await expect(page.getByRole("toolbar")).toBeVisible();
	});
});
