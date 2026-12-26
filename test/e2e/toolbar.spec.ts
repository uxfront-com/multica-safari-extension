import type { Page } from "@playwright/test";

import {
	LOCAL,
	boxOf,
	chooseWorkspace,
	commentOnText,
	commentToggle,
	drag,
	expect,
	test,
} from "./extension.js";

const grip = (page: Page) => page.getByRole("button", { name: "Move the toolbar" });
const tip = (page: Page) => page.locator(".tip");

test.beforeEach(async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await chooseWorkspace(page, "Studio");
	await page.keyboard.press("Escape");
});

const BUTTONS = [
	["Move the toolbar", "Drag to move the toolbar, or press"],
	["Comment", "CommentC"],
	["Remarks 1", "RemarksR"],
	["Send 1 to Triager", "Send 1 to Triager"],
	["Change", "Change where it goes, and its labels"],
	["Turn off review mode", "Turn off review mode⌃⇧R"],
] as const;

test("each button has a name, and a tooltip on hover with its shortcut", async ({ page }) => {
	const toolbar = page.getByRole("toolbar", { name: "Multica Review" });
	await expect(toolbar.getByRole("button")).toHaveCount(BUTTONS.length);
	for (const [name, words] of BUTTONS) {
		const button = toolbar.getByRole("button", { exact: true, name });
		await expect(button.locator("svg")).toHaveCount(1);
		await button.hover();
		await expect(tip(page)).toHaveText(words);
		await expect(tip(page)).toBeInViewport({ ratio: 1 });
	}
	await page.mouse.move(200, 200);
	await expect(tip(page)).toBeHidden();
});

test("the tooltips show on focus too, and Escape takes one away", async ({ page }) => {
	await page.getByRole("button", { exact: true, name: "Change" }).focus();
	for (let press = 0; press < 4; press += 1) {
		await page.keyboard.press("ArrowLeft");
	}
	for (const [index, [name, words]] of BUTTONS.entries()) {
		if (index > 0) {
			await page.keyboard.press("ArrowRight");
		}
		await expect(page.getByRole("button", { exact: true, name })).toBeFocused();
		await expect(tip(page)).toHaveText(words);
	}
	await page.keyboard.press("Escape");
	await expect(tip(page)).toBeHidden();
});

test("a pointer can move onto a tooltip without losing it", async ({ page }) => {
	await commentToggle(page).hover();
	await expect(tip(page)).toBeVisible();
	const { height, width, x, y } = await boxOf(page, ".tip");
	await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 });
	await page.waitForTimeout(200);
	await expect(tip(page)).toBeVisible();
});

test("the tooltips leave the letters out while they're off", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await page.getByRole("switch", { name: /Letter shortcuts/ }).click();
	await commentToggle(page).hover();
	await expect(tip(page)).toHaveText("Comment⌥C");
	await page.getByRole("button", { name: "Remarks 1" }).hover();
	await expect(tip(page)).toHaveText("Remarks");
});

test("the count on Send and on Remarks follows an add and a delete", async ({ page }) => {
	await commentOnText(page, "Sunday", "Which one?");
	await expect(page.getByRole("button", { name: "Send 2 to Triager" })).toHaveText(
		"Send 2 to Triager",
	);
	await expect(page.getByRole("button", { name: "Remarks 2" })).toHaveText("2");
	await page.getByRole("button", { name: /^Remark 1: / }).click();
	await page.getByRole("button", { exact: true, name: "Delete" }).click();
	await expect(page.getByRole("button", { name: "Send 1 to Triager" })).toHaveText(
		"Send 1 to Triager",
	);
	await expect(page.getByRole("button", { name: "Remarks 1" })).toHaveText("1");
});

test("a long agent's name is cut on the button, and whole in its name and tooltip", async ({
	extension,
	page,
}) => {
	const name = "The agent that sorts every single remark of the storefront";
	extension.multica.studioAgentName = name;
	await page.reload();
	const send = page.getByRole("button", { name: `Send 1 to ${name}` });
	await send.hover();
	await expect(tip(page)).toHaveText(`Send 1 to ${name}`);
	expect((await send.boundingBox())?.width).toBeLessThanOrEqual(260);
});

/** Where the toolbar stands in the window. */
async function placeOf(page: Page): Promise<string> {
	const { width, x } = await boxOf(page, ".toolbar");
	const { width: whole } = page.viewportSize() ?? { width: 0 };
	const middle = x + width / 2;
	return x < 20 ? "left" : x + width > whole - 20 ? "right" : `${Math.round(middle - whole / 2)}`;
}

test("a press on the grip moves it to the next place, which a reload keeps", async ({ page }) => {
	expect(await placeOf(page)).toBe("0");
	await grip(page).click();
	expect(await placeOf(page)).toBe("right");
	await page.reload();
	await expect(grip(page)).toBeVisible();
	await expect.poll(() => placeOf(page)).toBe("right");
	await grip(page).focus();
	await page.keyboard.press("Enter");
	expect(await placeOf(page)).toBe("left");
	await page.keyboard.press("Enter");
	expect(await placeOf(page)).toBe("0");
});

test("a drag of the grip snaps it to the nearest place", async ({ page }) => {
	const grab = async (by: number) => {
		const { height, width, x, y } = await boxOf(page, ".grip");
		const from = { x: x + width / 2, y: y + height / 2 };
		await drag(page, from, { x: from.x + by, y: from.y });
	};
	await grab(-300);
	expect(await placeOf(page)).toBe("left");
	await grab(30);
	expect(await placeOf(page)).toBe("left");
	await grab(700);
	expect(await placeOf(page)).toBe("right");
	await grab(-380);
	expect(await placeOf(page)).toBe("0");
});

test("a key on the grip moves it after a drag too", async ({ page }) => {
	const { height, width, x, y } = await boxOf(page, ".grip");
	const from = { x: x + width / 2, y: y + height / 2 };
	await drag(page, from, { x: from.x - 300, y: from.y });
	expect(await placeOf(page)).toBe("left");
	await grip(page).focus();
	await page.keyboard.press("Enter");
	expect(await placeOf(page)).toBe("0");
	await page.keyboard.press("Space");
	expect(await placeOf(page)).toBe("right");
});
