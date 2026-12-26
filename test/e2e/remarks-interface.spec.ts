import type { Locator, Page } from "@playwright/test";

import { ANSWER_LOST, AUTOMERGE, UNREACHABLE } from "../support/fake-multica.js";
import {
	LOCAL,
	PHONE,
	boxOf,
	changeButton,
	chooseWorkspace,
	commentOnArea,
	commentOnElement,
	commentOnText,
	commentToggle,
	cover,
	drag,
	expect,
	interceptAnswers,
	isUncovered,
	pressLetter,
	reviewOf,
	selectText,
	sendSheet,
	startCommentMode,
	resize,
	test,
} from "./extension.js";
import { pixelsOf } from "./pixels.js";

const pin = (page: Page, number: number) =>
	page.getByRole("button", { name: new RegExp(`^Remark ${number}: `) });
const editor = (page: Page) => page.getByRole("textbox", { name: "Edit your comment" });
const field = (page: Page) => page.getByRole("textbox", { name: "Comment on the element" });
const status = (page: Page) => page.getByRole("status");
const undo = (page: Page) => page.getByRole("button", { exact: true, name: "Undo" });

const panel = (page: Page) => page.getByRole("region", { name: "Remarks" });
const rows = (page: Page) => panel(page).getByRole("listitem");
const remarksButton = (page: Page) => page.getByRole("button", { name: /^Remarks \d/ });
/** What a row's own focus is on. */
const subject = (page: Page, index: number) => rows(page).nth(index).locator(".subject");

/** Leaves 3 remarks, of each kind, far apart on the page. */
async function commentThrice(page: Page): Promise<void> {
	await page.addStyleTag({ content: "#buy { display: block; margin-top: 1200px }" });
	await commentOnText(page, "2 for 1", "Wrong price");
	await commentOnArea(page, { height: 60, width: 90, x: 60, y: 400 }, "Too empty");
	await page.locator("#buy").evaluate((buy) => buy.scrollIntoView({ block: "center" }));
	await commentOnElement(page, "#buy", "Too small");
	await commentToggle(page).click();
}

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

test.describe("R1", () => {
	test("the panel is a labelled region, and the page beside it stays usable", async ({ page }) => {
		await remarksButton(page).click();
		await expect(panel(page)).toBeFocused();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await page.locator("#buy").click();
		await expect(page.locator("#buy")).toHaveText("Bought");
		await expect(panel(page)).toBeVisible();
		await page.mouse.wheel(0, 300);
		await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
	});

	test("Escape closes it, and gives the focus back to its button", async ({ page }) => {
		await commentOnText(page, "2 for 1", "Wrong price");
		await remarksButton(page).click();
		await page.keyboard.press("ArrowDown");
		await page.keyboard.press("Escape");
		await expect(panel(page)).toHaveCount(0);
		await expect(remarksButton(page)).toBeFocused();
		await expect(remarksButton(page)).toHaveAttribute("aria-expanded", "false");
	});
});

test.describe("R2", () => {
	test.beforeEach(async ({ page }) => {
		await commentThrice(page);
		await remarksButton(page).click();
	});

	test("the pointer or the focus on a pin or its row lights both", async ({ page }) => {
		await page.evaluate(() => scrollTo(0, 0));
		const lit = async (number?: number) => {
			await expect(page.locator(".remark.is-lit")).toHaveCount(number === undefined ? 0 : 1);
			await expect(page.locator(".pin.is-lit")).toHaveCount(number === undefined ? 0 : 1);
			if (number !== undefined) {
				await expect(page.locator(".pin.is-lit")).toHaveText(String(number));
				await expect(page.locator(".remark.is-lit")).toHaveAttribute("data-number", String(number));
			}
		};
		await rows(page).nth(1).hover();
		await lit(2);
		await pin(page, 1).hover();
		await lit(1);
		await remarksButton(page).hover();
		await lit();
		await subject(page, 0).focus();
		await lit(1);
		await pin(page, 2).focus();
		await lit(2);
	});

	test("a click on a row scrolls to its pin, and one on a pin opens its comment", async ({
		page,
	}) => {
		for (const index of [0, 2, 1]) {
			await subject(page, index).click();
			await expect(page.locator("button.pin.current")).toHaveText(String(index + 1));
			expect(await isUncovered(pin(page, index + 1))).toBe(true);
			await expect(editor(page)).toHaveCount(0);
		}
		await pin(page, 2).click();
		await expect(editor(page)).toHaveValue("Too empty");
	});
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
	/** The controls that show and are too small, all measured at once. */
	const isLargeEnough = async () => {
		const small = await page
			.locator("multica-review")
			.locator("button, input, textarea, select, a, .switch")
			.evaluateAll((controls) =>
				controls.flatMap((control) => {
					const { height, width } = control.getBoundingClientRect();
					const isTooSmall = control.checkVisibility() && Math.min(height, width) < 24;
					return isTooSmall ? [control.outerHTML.slice(0, 80)] : [];
				}),
			);
		expect(small).toEqual([]);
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
	await undo(page).click();
	await chooseWorkspace(page, "Studio");
	await page.getByRole("checkbox", { name: "bug" }).check();
	await isLargeEnough();
	await resize(page, PHONE);
	await expect(panel(page)).toBeHidden();
	await isLargeEnough();
	await sendSheet(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(page.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();
	await isLargeEnough();
	await changeButton(page).click();
	await isLargeEnough();
});

test.describe("R5", () => {
	test("a row shows its number, what it's about and the comment", async ({ page }) => {
		await commentThrice(page);
		await remarksButton(page).click();
		const about = ["2 for 1", "An area of the page", "button “Buy”"];
		for (const [index, comment] of ["Wrong price", "Too empty", "Too small"].entries()) {
			const row = rows(page).nth(index);
			await expect(row).toHaveAttribute("data-number", String(index + 1));
			await expect(subject(page, index)).toHaveText(about[index] ?? "");
			await expect(row.locator(".comment")).toHaveText(comment);
			await expect(row.getByRole("img", { name: "Screenshot" })).toBeVisible();
		}
	});

	test("a long quote takes 2 lines, and shows in full once its row is chosen", async ({ page }) => {
		const words = "Every shirt of the spring collection ships within two days ".repeat(5).trim();
		await page.locator("#offer").evaluate((offer, text) => offer.append(` ${text}`), words);
		await page.locator("#offer").evaluate((offer) => offer.normalize());
		await commentOnText(page, words, "Too long");
		await remarksButton(page).click();
		const height = async () => (await subject(page, 0).boundingBox())?.height ?? 0;
		expect(await height()).toBeLessThanOrEqual(50);
		await subject(page, 0).click();
		expect(await height()).toBeGreaterThan(90);
		await expect(subject(page, 0)).toHaveText(words);
	});
});

test.describe("R6", () => {
	test.beforeEach(async ({ page }) => {
		await commentOnText(page, "2 for 1", "Wrong price");
		await remarksButton(page).click();
	});

	test("Edit and Delete show on hover and on focus, each with a name and a tooltip", async ({
		page,
	}) => {
		const actions = page.locator(".row-actions");
		await page.mouse.move(200, 300);
		await expect(actions).toHaveCSS("opacity", "0");
		await rows(page).hover();
		await expect(actions).toHaveCSS("opacity", "1");
		for (const name of ["Edit", "Delete"]) {
			const button = page.getByRole("button", { name: `${name} remark 1` });
			await expect(button).toHaveText("");
			await button.hover();
			await expect(page.locator(".tip")).toHaveText(name);
		}
		await page.mouse.move(200, 300);
		await expect(actions).toHaveCSS("opacity", "0");
		await subject(page, 0).focus();
		await expect(actions).toHaveCSS("opacity", "1");
	});

	test("a click on the comment edits it in its row", async ({ page }) => {
		await rows(page).getByText("Wrong price").click();
		await expect(rows(page).getByRole("textbox", { name: "Edit your comment" })).toBeFocused();
		await editor(page).fill("Old price");
		await page.keyboard.press("Meta+Enter");
		await expect(rows(page).locator(".comment")).toHaveText("Old price");
	});
});

test.describe("R6 where nothing hovers", () => {
	test.use({ hasTouch: true, isMobile: true });

	test("Edit and Delete are always shown", async ({ page }) => {
		await commentOnText(page, "2 for 1", "Wrong price");
		await remarksButton(page).click();
		await expect(page.locator(".row-actions")).toHaveCSS("opacity", "1");
	});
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

test.describe("R9", () => {
	test.beforeEach(async ({ page }) => {
		await commentThrice(page);
	});

	test("the arrows move, Return opens and Delete removes", async ({ page }) => {
		await pressLetter(page, "r");
		await expect(panel(page)).toBeFocused();
		for (const [key, index] of [
			["ArrowDown", 0],
			["ArrowDown", 1],
			["ArrowDown", 2],
			["ArrowDown", 2],
			["ArrowUp", 1],
		] as const) {
			await page.keyboard.press(key);
			await expect(subject(page, index)).toBeFocused();
			await expect(subject(page, index)).toHaveCSS("outline-width", "3px");
		}
		await page.keyboard.press("Enter");
		await expect(editor(page)).toHaveValue("Too empty");
		await page.keyboard.press("Escape");
		await expect(subject(page, 1)).toBeFocused();
		await page.keyboard.press("Delete");
		await expect(rows(page)).toHaveCount(2);
		await expect(subject(page, 1)).toBeFocused();
		await expect(rows(page).nth(1)).toContainText("Too small");
		// A Mac's delete key is Backspace.
		await page.keyboard.press("Backspace");
		await expect(rows(page)).toHaveCount(1);
		await expect(subject(page, 0)).toBeFocused();
	});

	for (const [size, viewport] of [
		["a desktop", { height: 500, width: 1280 }],
		["a phone", PHONE],
	] as const) {
		test(`nothing covers a pin or a control that has the focus, on ${size}`, async ({ page }) => {
			await chooseWorkspace(page, "Studio");
			await page.getByRole("checkbox", { name: "bug" }).check();
			await changeButton(page).click();
			await resize(page, viewport);
			await remarksButton(page).click();
			await page.keyboard.press("ArrowDown");
			const seen = new Set<string>();
			for (let press = 0; press < 14; press += 1) {
				await page.keyboard.press("Tab");
				const focused = page.locator("multica-review :focus");
				if ((await focused.count()) === 0) {
					break;
				}
				const name = await focused.evaluate(
					(it) => it.ariaLabel ?? it.closest("label")?.textContent ?? "",
				);
				seen.add(name);
				expect(await isUncovered(focused), name).toBe(true);
			}
			expect(seen).toContain("Letter shortcutsC to comment, R for this panel");
			expect(seen).toContain("Comment");
		});
	}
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

test("R10 says how a send goes, and where the panel and the toolbar went", async ({
	extension,
	page,
}) => {
	await commentOnText(page, "2 for 1", "Wrong price");
	await remarksButton(page).click();
	await page.getByRole("button", { name: "Move to the other side" }).click();
	await expect(status(page)).toHaveText("The remarks are on the left");
	await page.getByRole("button", { name: "Move the toolbar" }).click();
	await expect(status(page)).toHaveText("The toolbar is on the right");
	await chooseWorkspace(page, "Studio");
	const send = page.getByRole("button", { exact: true, name: "Send 1 to Triager" });
	extension.multica.failures.set("createChat", UNREACHABLE);
	await send.click();
	await expect(status(page)).toHaveText("The review wasn't sent");
	extension.multica.failures.clear();
	const release = extension.multica.hold(({ op }) => op === "createChat");
	await send.click();
	await expect(status(page)).toHaveText("Sending the review");
	release();
	await expect(status(page)).toHaveText("The review was sent");
});

/** Says that a part has words, and a drawing beside them. */
async function hasWordsAndMark(part: Locator, words: string): Promise<void> {
	await expect(part).toContainText(words);
	await expect(part.locator("svg")).toBeVisible();
}

test.describe("R11", () => {
	test("a review that's being sent, refused, unconfirmed and sent", async ({ extension, page }) => {
		await commentOnText(page, "2 for 1", "Wrong price");
		await chooseWorkspace(page, "Studio");
		const sheet = sendSheet(page);
		const inToolbar = (name: string) => page.getByRole("toolbar").getByRole("button", { name });
		extension.multica.failures.set("createChat", UNREACHABLE);
		await inToolbar("Send 1 to Triager").click();
		await hasWordsAndMark(sheet.locator(".problem"), "Multica can't be reached.");

		extension.multica.failures.clear();
		extension.multica.losesAnswer = true;
		const release = extension.multica.hold(({ op }) => op === "createChat");
		await inToolbar("Send 1 to Triager").click();
		await hasWordsAndMark(inToolbar("Sending 1…"), "Sending 1…");
		await changeButton(page).click();
		await remarksButton(page).click();
		await hasWordsAndMark(rows(page).locator(".note:visible"), "In a review that's being sent");
		release();
		await hasWordsAndMark(inToolbar("Not confirmed"), "Not confirmed");
		await inToolbar("Not confirmed").click();
		await hasWordsAndMark(sheet.locator(".problem"), "Multica didn't answer in time.");
		await page.getByRole("button", { name: "Retry" }).click();
		await hasWordsAndMark(sheet.locator(".done"), "Your review was sent.");
		await expect(page.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();
	});

	test("a remark that's no longer on the page", async ({ page }) => {
		await commentOnElement(page, "#buy", "Too small");
		await remarksButton(page).click();
		await expect(rows(page).locator(".note:visible")).toHaveCount(0);
		await page.locator("#buy").evaluate((buy) => buy.remove());
		await hasWordsAndMark(
			rows(page).locator(".note:visible"),
			"This element is no longer on the page.",
		);
	});
});

test("R12 the empty panel teaches the one move", async ({ page }) => {
	await remarksButton(page).click();
	await expect(panel(page)).toContainText("Press C, then click anything on the page.");
	await page.getByRole("switch", { name: /Letter shortcuts/ }).click();
	await expect(panel(page)).toContainText("Press ⌥C, then click anything on the page.");
	await commentOnText(page, "2 for 1", "Wrong price");
	await expect(panel(page)).not.toContainText("then click anything");
});

test("R13 under 700px the panel is a sheet, at most half the window, and the pins stay in view", async ({
	page,
}) => {
	await commentThrice(page);
	for (let more = 0; more < 5; more += 1) {
		await commentOnText(page, "Sunday", `Which one, ${more}?`);
	}
	await resize(page, PHONE);
	await remarksButton(page).click();
	const box = await boxOf(page, ".panel");
	const toolbar = await boxOf(page, ".toolbar");
	expect(box.height).toBeLessThanOrEqual(PHONE.height / 2);
	expect(box.y + box.height).toBeLessThanOrEqual(toolbar.y);
	expect(box.y).toBeGreaterThanOrEqual(PHONE.height / 3);
	await expect(page.getByRole("button", { name: "Move to the other side" })).toHaveCount(0);
	await panel(page).focus();
	for (const number of [1, 2, 3]) {
		await page.keyboard.press("ArrowDown");
		expect(await isUncovered(pin(page, number))).toBe(true);
	}
	await resize(page, { height: 800, width: 700 });
	expect((await boxOf(page, ".panel")).height).toBe(800);
});

for (const colorScheme of ["light", "dark"] as const) {
	test(`R14 text has a contrast of 4.5 to 1 in ${colorScheme}`, async ({ extension, page }) => {
		await page.emulateMedia({ colorScheme });
		await commentOnElement(page, "#buy", "Too small");
		await page.getByRole("button", { name: "Remarks 1" }).click();
		await pin(page, 1).click();
		await page.keyboard.type("!");
		await page.keyboard.press("Escape");
		await everyTextStandsOut(page);
		await page.getByRole("button", { name: "Discard" }).click();
		await page.addStyleTag({ content: "#buy { display: none }" });
		await chooseWorkspace(page, "Studio");
		await page.getByRole("checkbox", { name: "bug" }).check();
		await expect.poll(async () => (await reviewOf(page)).labels).toHaveLength(1);
		extension.multica.labels.set("workspace-1", [AUTOMERGE]);
		await changeButton(page).click();
		await changeButton(page).click();
		await expect(
			sendSheet(page).locator("small:visible").getByText("no longer in Multica"),
		).toHaveCount(1);
		await page.getByRole("button", { name: "Edit remark 1" }).hover();
		await expect(page.locator(".tip")).toBeVisible();
		await everyTextStandsOut(page);
		await page.getByRole("checkbox", { name: "bug" }).click();
		extension.multica.failures.set("sendMessage", ANSWER_LOST);
		await page.getByRole("button", { exact: true, name: "Send 1 to Triager" }).click();
		await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
		await everyTextStandsOut(page);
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

/** Measures each text of the interface that shows, against what's behind it. */
async function everyTextStandsOut(page: Page): Promise<void> {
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
}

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

const panelX = async (page: Page) => (await boxOf(page, ".panel")).x;

test.describe("R16", () => {
	test("a drag or its button moves the panel, and the site remembers the side", async ({
		page,
	}) => {
		await remarksButton(page).click();
		expect(await panelX(page)).toBe(940);
		await drag(page, { x: 1000, y: 24 }, { x: 300, y: 24 });
		expect(await panelX(page)).toBe(0);
		await page.reload();
		await expect(panel(page)).toBeVisible();
		await expect.poll(() => panelX(page)).toBe(0);
		await page.getByRole("button", { name: "Move to the other side" }).click();
		expect(await panelX(page)).toBe(940);
	});

	test("it folds into the Remarks button with R or its own button, and stays folded", async ({
		page,
	}) => {
		await commentOnElement(page, "#buy", "Too small");
		await commentToggle(page).click();
		// A new site starts with the panel folded.
		await expect(panel(page)).toHaveCount(0);
		await pressLetter(page, "r");
		await expect(panel(page)).toBeVisible();
		await page.reload();
		await expect(panel(page)).toBeVisible();
		await page.getByRole("button", { name: "Collapse" }).click();
		await expect(panel(page)).toHaveCount(0);
		await expect(remarksButton(page)).toHaveText("1");
		await expect(remarksButton(page)).toBeFocused();
		await expect(pin(page, 1)).toBeVisible();
		await page.reload();
		await expect(pin(page, 1)).toBeVisible();
		await expect(panel(page)).toHaveCount(0);
		await pressLetter(page, "r");
		await pressLetter(page, "r");
		await expect(panel(page)).toHaveCount(0);
	});

	test("the toolbar goes to 3 places along the bottom, dragged or not", async ({ page }) => {
		const middle = async () => {
			const box = await boxOf(page, ".toolbar");
			return box.x + box.width / 2;
		};
		expect(await middle()).toBeCloseTo(640, 0);
		const grip = page.getByRole("button", { name: "Move the toolbar" });
		await grip.click();
		expect(await middle()).toBeGreaterThan(900);
		const { x: left, y: top } = await boxOf(page, ".grip");
		await drag(page, { x: left + 8, y: top + 8 }, { x: 20, y: top + 8 });
		expect(await middle()).toBeLessThan(400);
		await page.reload();
		await expect(grip).toBeVisible();
		await expect.poll(middle).toBeLessThan(400);
	});
});
