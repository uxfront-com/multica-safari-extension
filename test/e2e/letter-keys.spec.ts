import { PARTS, commentToggle, cover, expect, test } from "./extension.js";

test.beforeEach(async ({ extension, page }) => {
	await page.goto(PARTS);
	await extension.clickButton();
	await expect(commentToggle(page)).toHaveAttribute("aria-keyshortcuts", "C Alt+C");
});

const remarks = { name: "Remarks" };

for (const [name, selector] of [
	["an input", "#field"],
	["a text area", "#area"],
	["editable text", "#editable"],
] as const) {
	test(`typing in ${name} writes the letters`, async ({ page }) => {
		await page.locator(selector).focus();
		await page.keyboard.type("cr");
		await page.keyboard.press("Alt+KeyC");
		await expect(cover(page)).toHaveCount(0);
		await expect(page.getByRole("region", remarks)).toHaveCount(0);
		const written = page.locator(selector);
		expect(
			selector === "#editable" ? await written.textContent() : await written.inputValue(),
		).toContain("cr");
	});
}

test("a field inside a closed web component gets its letters", async ({ page }) => {
	await page.evaluate("document.querySelector('#closed').inside.focus()");
	await page.keyboard.type("cr");
	expect(await page.evaluate("document.querySelector('#closed').inside.value")).toBe("cr");
	await expect(cover(page)).toHaveCount(0);
});

test("the letters go in a comment, too", async ({ page }) => {
	await page.keyboard.press("c");
	await page.mouse.click(700, 500);
	const field = page.getByRole("textbox", { name: "Comment on the element" });
	await expect(field).toBeFocused();
	await page.keyboard.type("crc");
	await expect(field).toHaveValue("crc");
});

test("a key that a script makes does nothing", async ({ page }) => {
	await page.evaluate(() => {
		for (const key of ["c", "r"]) {
			document.body.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key }));
		}
	});
	await expect(cover(page)).toHaveCount(0);
	await expect(page.getByRole("region", remarks)).toHaveCount(0);
});

test("⌘C and ⌘R stay with the page and Safari", async ({ page }) => {
	await page.evaluate(() => {
		const keys: Array<string> = [];
		Object.assign(globalThis, { keys });
		addEventListener("keydown", (event) => {
			keys.push(`${event.key} ${event.defaultPrevented}`);
			event.preventDefault();
		});
	});
	await page.keyboard.press("Meta+c");
	await page.keyboard.press("Meta+r");
	expect(await page.evaluate("keys")).toEqual(["Meta false", "c false", "Meta false", "r false"]);
	await expect(cover(page)).toHaveCount(0);
	await expect(page.getByRole("region", remarks)).toHaveCount(0);
});

test("R opens and closes the list, and its switch turns the letters off on every page", async ({
	page,
}) => {
	const list = page.getByRole("region", remarks);
	await page.keyboard.press("r");
	await expect(list).toBeFocused();
	await page.keyboard.press("r");
	await expect(list).toHaveCount(0);
	await page.keyboard.press("r");
	const letters = page.getByRole("switch", { name: "Letter shortcuts" });
	await expect(letters).toBeChecked();
	await letters.click();
	await expect(letters).not.toBeChecked();

	await page.reload();
	await expect(commentToggle(page)).toHaveAttribute("aria-keyshortcuts", "Alt+C");
	// It's still open, as it was before the reload.
	await expect(list).toBeVisible();
	await page.keyboard.press("c");
	await page.keyboard.press("r");
	await expect(cover(page)).toHaveCount(0);
	await expect(list).toBeVisible();
	await page.keyboard.press("Alt+KeyC");
	await expect(cover(page)).toBeVisible();
});
