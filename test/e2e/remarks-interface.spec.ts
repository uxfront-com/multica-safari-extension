import type { Page } from "@playwright/test";

import {
	LOCAL,
	boxOf,
	commentOnArea,
	commentOnElement,
	commentOnText,
	commentToggle,
	cover,
	expect,
	interceptAnswers,
	reviewOf,
	selectText,
	startCommentMode,
	test,
} from "./extension.js";
import { pixelsOf } from "./pixels.js";

const pin = (page: Page, number: number) =>
	page.getByRole("button", { name: new RegExp(`^Remark ${number}: `) });
const editor = (page: Page) => page.getByRole("textbox", { name: "Edit your comment" });
const field = (page: Page) => page.getByRole("textbox", { name: "Comment on the element" });
const status = (page: Page) => page.getByRole("status");
const undo = (page: Page) => page.getByRole("button", { exact: true, name: "Undo" });

/** Starts a comment on the button, with some text that isn't saved. */
async function writeOnButton(page: Page, text: string): Promise<void> {
	await startCommentMode(page);
	const { x, y } = await boxOf(page, "#buy");
	await page.mouse.click(x + 5, y + 5);
	await expect(field(page)).toBeFocused();
	await page.keyboard.type(text);
}

test.beforeEach(async ({ extension, page }) => {
	await page.goto(LOCAL);
	await page.addStyleTag({ content: "main { padding: 60px }" });
	await extension.clickButton();
	await expect(page.getByRole("toolbar")).toBeVisible();
});

test.describe("R3", () => {
	for (const [name, background] of [
		["a black page", "#000"],
		["a white page", "#fff"],
		["a photo", "repeating-conic-gradient(#fff 0 25%, #000 0 50%) 0 0 / 6px 6px"],
	] as const) {
		test(`a pin's ring stands out on ${name}`, async ({ page }) => {
			await commentOnText(page, "2 for 1", "Wrong price");
			await page.evaluate((value) => {
				document.body.style.background = value;
			}, background);
			const box = await pin(page, 1).boundingBox();
			const { height, width, x, y } = box ?? { height: 0, width: 0, x: 0, y: 0 };
			// A row of pixels through the middle: the page, the ring's 2 pixels, then the pin.
			const image = await page.screenshot({
				clip: { height: 1, width: 4, x: x - 2, y: Math.round(y + height / 2) },
			});
			const { colors } = await pixelsOf(page, image.toString("base64"));
			expect(colors).toContain("255,255,255");
			expect(colors).toContain("11,110,143");
			expect(contrast("255,255,255", "11,110,143")).toBeGreaterThanOrEqual(3);
			expect(width).toBeGreaterThanOrEqual(24);
			await expect(pin(page, 1)).toHaveCSS("box-shadow", /rgba?\(16, 36, 45/);
		});
	}
});

test("R4 every control is at least 24 by 24 pixels", async ({ page }) => {
	await commentOnElement(page, "#buy", "Too small");
	const isLargeEnough = async () => {
		for (const control of await page
			.locator("multica-review")
			.locator("button, input, textarea, .switch")
			.filter({ visible: true })
			.all()) {
			const box = await control.boundingBox();
			const name = await control.evaluate((element) => element.outerHTML.slice(0, 80));
			expect(Math.min(box?.height ?? 0, box?.width ?? 0), name).toBeGreaterThanOrEqual(24);
		}
	};
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await isLargeEnough();
	await pin(page, 1).click();
	await isLargeEnough();
	await page.keyboard.type("!");
	await page.keyboard.press("Escape");
	await isLargeEnough();
	await page.getByRole("button", { name: "Discard" }).click();
	await page.getByRole("button", { name: "Delete remark 1" }).click();
	await expect(undo(page)).toBeVisible();
	await isLargeEnough();
});

test.describe("R7", () => {
	test.beforeEach(async ({ page }) => {
		await commentOnElement(page, "#buy", "Too small");
		await commentToggle(page).click();
		await commentOnText(page, "2 for 1", "Wrong price");
	});

	test("deletes at once from the list, and Undo puts it back in its place", async ({ page }) => {
		await page.getByRole("button", { name: "Remarks 2" }).click();
		const items = page.getByRole("region", { name: "Remarks" }).getByRole("listitem");
		await page.getByRole("button", { name: "Delete remark 1" }).click();
		await expect(items).toHaveCount(1);
		await expect(page.locator(".undo")).toContainText("Remark deleted.");
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await undo(page).click();
		await expect(items).toHaveCount(2);
		await expect(items.nth(0)).toContainText("Too small");
		await expect(items.nth(0).getByRole("img")).toBeVisible();
		await expect(undo(page)).toHaveCount(0);
	});

	test("deletes from a pin, and ⌘Z puts it back", async ({ page }) => {
		await pin(page, 1).click();
		await page.getByRole("button", { exact: true, name: "Delete" }).click();
		await expect(page.locator("button.pin")).toHaveText(["1"]);
		await page.keyboard.press("Meta+z");
		await expect(page.locator("button.pin")).toHaveText(["1", "2"]);
		await expect(pin(page, 1)).toBeFocused();
		await expect(pin(page, 1)).toHaveAccessibleName("Remark 1: Too small");
	});

	test("⌘Z stays with a field and with the page", async ({ page }) => {
		await pin(page, 1).click();
		await page.getByRole("button", { exact: true, name: "Delete" }).click();
		await expect(undo(page)).toBeVisible();
		await page.locator("#buy").focus();
		await page.keyboard.press("Meta+z");
		await pin(page, 1).click();
		await expect(editor(page)).toBeFocused();
		await page.keyboard.press("Meta+z");
		await page.waitForTimeout(300);
		expect((await reviewOf(page)).remarks).toHaveLength(1);
	});

	test("the offer ends after 8 seconds", async ({ page }) => {
		await page.clock.install();
		await pin(page, 1).click();
		await page.getByRole("button", { exact: true, name: "Delete" }).click();
		await expect(undo(page)).toBeVisible();
		await page.clock.runFor(7500);
		await expect(undo(page)).toBeVisible();
		await page.clock.runFor(1000);
		await expect(undo(page)).toHaveCount(0);
	});
});

test.describe("R8", () => {
	test("the box opens beside its pin and inside the window, also at its corners", async ({
		page,
	}) => {
		const buy = page.locator("#buy");
		for (const place of [
			"top:0; left:0",
			"top:0; right:0",
			"bottom:0; left:0",
			"bottom:0; right:0",
		]) {
			await buy.evaluate((element, style) => {
				element.style.cssText = `position:fixed; ${style}`;
			}, place);
			await startCommentMode(page);
			const { height, width, x, y } = await boxOf(page, "#buy");
			await page.keyboard.press("Tab");
			await page.mouse.click(x + width / 2, y + height / 2);
			await expect(field(page)).toBeFocused();
			await expect(page.locator(".composer")).toBeInViewport({ ratio: 1 });
			const box = await boxOf(page, ".composer");
			const mark = await boxOf(page, "span.pin");
			const apart = Math.max(
				box.x - (mark.x + mark.width),
				mark.x - (box.x + box.width),
				box.y - (mark.y + mark.height),
				mark.y - (box.y + box.height),
			);
			expect(apart).toBeLessThan(80);
			await page.keyboard.press("Escape");
		}
	});

	test("Escape closes an empty box, and asks when there's unsaved text", async ({ page }) => {
		await writeOnButton(page, "Half");
		await page.keyboard.press("Escape");
		const keep = page.getByRole("button", { name: "Keep writing" });
		await expect(keep).toBeFocused();
		await keep.click();
		await expect(field(page)).toBeFocused();
		await expect(field(page)).toHaveValue("Half");
		await field(page).fill("");
		await page.keyboard.press("Escape");
		await expect(field(page)).toHaveCount(0);
		await expect(cover(page)).toBeFocused();
		await page.reload();
		await expect(page.getByRole("toolbar")).toBeVisible();
		await page.waitForTimeout(700);
		await expect(page.getByRole("textbox")).toHaveCount(0);
	});

	test("a new comment comes back after a reload, with a picture", async ({ page }) => {
		await writeOnButton(page, "Half a comm");
		await page.reload();
		await expect(field(page)).toHaveValue("Half a comm");
		await expect(field(page)).toBeFocused();
		await expect(page.locator(".about")).toHaveText("button “Buy”");
		await page.keyboard.press("Meta+Enter");
		await expect(field(page)).toHaveCount(0);
		expect((await reviewOf(page)).remarks).toMatchObject([
			{ comment: "Half a comm", kind: "element", picture: "whole" },
		]);
		await page.reload();
		await expect(pin(page, 1)).toBeVisible();
		await page.waitForTimeout(700);
		await expect(page.getByRole("textbox")).toHaveCount(0);
	});

	for (const from of ["its pin", "its row"]) {
		test(`an edit from ${from} comes back as an edit after a reload`, async ({ page }) => {
			await commentOnElement(page, "#buy", "Too small");
			if (from === "its pin") {
				await pin(page, 1).click();
			} else {
				await page.getByRole("button", { name: "Remarks 1" }).click();
				await page.getByRole("button", { name: "Edit remark 1" }).click();
			}
			await expect(editor(page)).toBeFocused();
			await editor(page).fill("Too small to press");
			await page.reload();
			await expect(editor(page)).toHaveValue("Too small to press");
			await page.keyboard.press("Meta+Enter");
			await expect(editor(page)).toHaveCount(0);
			expect((await reviewOf(page)).remarks).toMatchObject([{ comment: "Too small to press" }]);
			expect((await reviewOf(page)).remarks).toHaveLength(1);
		});
	}

	test("an edit of a remark that's gone comes back as a new one, and says so", async ({ page }) => {
		await commentOnElement(page, "#buy", "Too small");
		await pin(page, 1).click();
		await editor(page).fill("Too small to press");
		await page.evaluate(async () => {
			const reply = await toBackground<{ remarks: Array<{ id: string }> }>({ type: "review" });
			const id = reply.ok ? reply.value.remarks[0]?.id : undefined;
			await toBackground({ id, type: "deleteRemark" });
		});
		await page.reload();
		await expect(field(page)).toHaveValue("Too small to press");
		await expect(page.locator(".composer")).toContainText("so this saves as a new one.");
	});

	test("text comes back once the app is on its page again", async ({ page }) => {
		await writeOnButton(page, "Half");
		await page.evaluate(() => history.pushState({}, "", "/other"));
		await expect(page.getByRole("alert").filter({ visible: true })).toContainText(
			"The comment you were writing is kept",
		);
		await expect(field(page)).toHaveCount(0);
		await page.evaluate(() => history.back());
		await expect(field(page)).toHaveValue("Half");
	});

	test("text whose subject is gone opens too, and says so", async ({ page }) => {
		await selectText(page, "#offer", "Sunday");
		await page.keyboard.press("Alt+KeyC");
		const quote = page.getByRole("textbox", { name: "Comment on the selected text" });
		await expect(quote).toBeFocused();
		await page.keyboard.type("Which one?");
		await page.addInitScript(() => {
			addEventListener("DOMContentLoaded", () => document.querySelector("#offer")?.remove());
		});
		await page.reload();
		await expect(quote).toHaveValue("Which one?", { timeout: 9000 });
		await expect(page.locator(".composer")).toContainText("no longer on the page");
	});

	test("text that waits for its subject comes back before another comment starts", async ({
		page,
	}) => {
		await selectText(page, "#offer", "Sunday");
		await page.keyboard.press("Alt+KeyC");
		const quote = page.getByRole("textbox", { name: "Comment on the selected text" });
		await expect(quote).toBeFocused();
		await page.keyboard.type("Which one?");
		await page.addInitScript(() => {
			addEventListener("DOMContentLoaded", () => document.querySelector("#offer")?.remove());
		});
		await page.reload();
		await page.waitForTimeout(700);
		await expect(quote).toHaveCount(0);
		await commentToggle(page).click();
		await expect(quote).toHaveValue("Which one?", { timeout: 1000 });
		await expect(cover(page)).toHaveCount(0);
	});

	test("closing the list keeps an edit that isn't saved", async ({ page }) => {
		await commentOnElement(page, "#buy", "Too small");
		await page.getByRole("button", { name: "Remarks 1" }).click();
		await page.getByRole("button", { name: "Edit remark 1" }).click();
		await editor(page).fill("Half");
		await page.getByRole("button", { name: "Remarks 1" }).click();
		await expect(page.getByRole("region", { name: "Remarks" })).toHaveCount(0);
		await expect(editor(page)).toHaveValue("Half");
		await expect(editor(page)).toBeInViewport();
	});
});

test("R10 says what was saved, deleted and brought back", async ({ page }) => {
	await commentOnElement(page, "#buy", "Too small");
	await expect(status(page)).toHaveText("Remark 1 saved");
	await pin(page, 1).click();
	await editor(page).fill("Smaller");
	await page.keyboard.press("Meta+Enter");
	await expect(status(page)).toHaveText("Remark 1 saved");
	await page.keyboard.press("Enter");
	await page.getByRole("button", { exact: true, name: "Delete" }).click();
	await expect(status(page)).toHaveText("Remark 1 deleted");
	await page.keyboard.press("Meta+z");
	await expect(status(page)).toHaveText("Remark 1 is back");
	await interceptAnswers(page, "deleteRemark", { failure: "It can't be deleted now." });
	await page.keyboard.press("Enter");
	await page.getByRole("button", { exact: true, name: "Delete" }).click();
	await expect(page.getByRole("alert").filter({ visible: true })).toHaveText(
		"It can't be deleted now.",
	);
});

for (const colorScheme of ["light", "dark"] as const) {
	test(`R14 text has a contrast of 4.5 to 1 in ${colorScheme}`, async ({ page }) => {
		await page.emulateMedia({ colorScheme });
		await commentOnElement(page, "#buy", "Too small");
		await page.getByRole("button", { name: "Remarks 1" }).click();
		await pin(page, 1).click();
		await page.keyboard.type("!");
		await page.keyboard.press("Escape");
		const pairs = await page.locator("multica-review").evaluate((host) => {
			const texts = [];
			for (const each of host.shadowRoot?.querySelectorAll("*") ?? []) {
				const hasText = [...each.childNodes].some(
					(node) => node.nodeName === "#text" && node.nodeValue?.trim(),
				);
				if (!hasText || !each.checkVisibility() || each.matches(".unseen, :disabled")) {
					continue;
				}
				let background = "";
				for (let at: Element | null = each; at && background === ""; at = at.parentElement) {
					const { backgroundColor } = getComputedStyle(at);
					background = backgroundColor === "rgba(0, 0, 0, 0)" ? "" : backgroundColor;
				}
				texts.push({ background, color: getComputedStyle(each).color, text: each.textContent });
			}
			return texts;
		});
		expect(pairs.length).toBeGreaterThan(10);
		for (const { background, color, text } of pairs) {
			expect(contrast(color, background), `${text} ${color} ${background}`).toBeGreaterThanOrEqual(
				4.5,
			);
		}
	});
}

test("R14 the switch moves for 150ms at most, and not under reduced motion", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 0" }).click();
	const duration = () =>
		page
			.getByRole("switch")
			.evaluate((element) => getComputedStyle(element, "::before").transitionDuration);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	expect(await duration()).toBe("0.12s");
	await page.emulateMedia({ reducedMotion: "reduce" });
	expect(await duration()).toBe("0s");
});

test("R15 every remark has a picture, as a thumbnail that opens at its full size", async ({
	page,
}) => {
	await commentOnElement(page, "#buy", "Too small");
	await commentToggle(page).click();
	await commentOnArea(page, { height: 300, width: 500, x: 300, y: 200 }, "Too empty");
	await commentOnText(page, "2 for 1", "Wrong price");
	expect((await reviewOf(page)).remarks.map(({ picture }) => picture)).toEqual([
		"whole",
		"whole",
		"whole",
	]);
	await page.getByRole("button", { name: "Remarks 3" }).click();
	const open = page.getByRole("button", { name: "Open the screenshot of remark 2" });
	expect((await open.boundingBox())?.height).toBeLessThanOrEqual(90);
	await open.click();
	const view = page.getByRole("dialog", { name: "Screenshot" });
	await expect(view).toBeVisible();
	await expect(view.getByRole("img")).toHaveJSProperty("width", 1000);
	expect((await view.getByRole("img").boundingBox())?.width).toBeGreaterThan(490);
	await page.keyboard.press("Escape");
	await expect(view).toHaveCount(0);
	await expect(open).toBeFocused();
	await expect(page.getByRole("region", { name: "Remarks" })).toBeVisible();
});

/** The WCAG contrast between two colors, each with its red, green and blue. */
function contrast(one: string, other: string): number {
	const [first, second] = [luminance(one), luminance(other)];
	return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function luminance(color: string): number {
	const [red = 0, green = 0, blue = 0] = (color.match(/[\d.]+/g) ?? []).map((value) => {
		const part = Number(value) / 255;
		return part <= 0.04 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
