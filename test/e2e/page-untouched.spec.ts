import type { Page } from "@playwright/test";

import { PARTS, boxOf, cover, expect, pressLetter, startCommentMode, test } from "./extension.js";

const PARTS_OF_PAGE = ["#link", "#press", "#field", "#frame"];

/** Records every pointer, mouse, click and focus event at the window, before review mode is on. */
async function record(page: Page): Promise<void> {
	await page.evaluate(() => {
		const seen: Array<string> = [];
		Object.assign(globalThis, { seen });
		for (const type of [
			"pointerdown pointermove pointerup pointerover pointercancel",
			"mousedown mousemove mouseup mouseover click dblclick auxclick focusin focus",
		].flatMap((types) => types.split(" "))) {
			for (const capture of [true, false]) {
				addEventListener(
					type,
					({ target }) => {
						const name = target && "localName" in target ? String(target.localName) : "window";
						if (name !== "multica-review") {
							seen.push(`${type} on ${name}`);
						}
					},
					{ capture },
				);
				// An app's own listeners usually sit here, like one that closes a menu on any press.
				document.addEventListener(
					type,
					() => type.startsWith("focus") || seen.push(`${type} at all`),
					{
						capture,
					},
				);
			}
		}
	});
}

const seen = (page: Page) => page.evaluate<Array<string>>("seen");

test("a click in comment mode opens a comment, and the page gets nothing", async ({
	extension,
	page,
}) => {
	await page.goto(PARTS);
	await record(page);
	await extension.clickButton();
	await pressLetter(page, "c");
	await expect(cover(page)).toBeVisible();
	await page.evaluate("seen.length = 0");
	for (const part of PARTS_OF_PAGE) {
		const { height, width, x, y } = await boxOf(page, part);
		await page.mouse.click(x + width / 2, y + height / 2);
		await expect(page.getByRole("textbox", { name: "Comment on the element" })).toBeFocused();
		await page.keyboard.press("Escape");
		await expect(cover(page)).toBeFocused();
		// The second press comes while the picture is taken, with the interface hidden.
		await page.mouse.dblclick(x + width / 2, y + height / 2);
		await expect(page.getByRole("textbox", { name: "Comment on the element" })).toBeFocused();
		await page.keyboard.press("Escape");
	}
	expect(await seen(page)).toEqual([]);
	expect(page.url()).toBe(PARTS);
	await expect(page.locator("#press")).toHaveText("Add to cart");
	await expect(page.locator("#field")).not.toBeFocused();
});

test("a press on the page's own modal dialog does nothing in comment mode", async ({
	extension,
	page,
}) => {
	await page.goto(PARTS);
	await page.evaluate(() => {
		document.body.insertAdjacentHTML(
			"beforeend",
			`<dialog id="modal"><button onclick="this.textContent = 'Pressed'">In a dialog</button></dialog>`,
		);
	});
	await extension.clickButton();
	await pressLetter(page, "c");
	await expect(cover(page)).toBeVisible();
	await page.evaluate(() => document.querySelector<HTMLDialogElement>("#modal")?.showModal());
	const { x, y } = await boxOf(page, "#modal button");
	await page.mouse.click(x + 5, y + 5);
	await expect(page.locator("#modal button")).toHaveText("In a dialog");
	// The dialog blocks the interface, so nobody could write a comment or close it.
	await expect(page.getByRole("textbox", { name: /^Comment on/ })).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(cover(page)).toHaveCount(0);
	await page.mouse.click(x + 5, y + 5);
	await expect(page.locator("#modal button")).toHaveText("Pressed");
});

test("outside comment mode, the page takes clicks and selections as usual", async ({
	extension,
	page,
}) => {
	await page.goto(PARTS);
	await extension.clickButton();
	await startCommentMode(page);
	await page.keyboard.press("Escape");
	await page.locator("#press").click();
	await expect(page.locator("#press")).toHaveText("Pressed");
	await page.locator("#field").click();
	await expect(page.locator("#field")).toBeFocused();
	await page.locator("#last-row").dblclick({ position: { x: 12, y: 18 } });
	expect(await page.evaluate(() => getSelection()?.toString().trim())).toBe("Fourth");
	await page.frameLocator("#frame").getByRole("button").click();
	await page.locator("#link").click();
	expect(page.url()).toBe(`${PARTS}#followed`);
});
