import { expect, test } from "@playwright/test";

const HOSTILE = "http://localhost:4319/hostile.html";

test("the hostile page fails at both when nothing answers it", async ({ page }) => {
	await page.goto(HOSTILE);
	await page.click("#try");
	await expect(page.locator("#result")).toHaveText("0 of 2 worked");
	await expect(page.locator("#details")).toContainText(
		"Review mode is off, so this proves nothing",
	);
});

// Without this, a mistake in the hostile page would read as a safe extension.
test("the hostile page notices an extension that does answer", async ({ page }) => {
	await page.goto(HOSTILE);
	await page.evaluate(() => {
		Object.assign(globalThis, {
			browser: { runtime: { sendMessage: async () => ({ ok: true }) } },
		});
	});
	await page.click("#try");
	await expect(page.locator("#result")).toHaveText("2 of 2 worked");
});
