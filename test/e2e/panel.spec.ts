import type { Page } from "@playwright/test";

import { UNREACHABLE } from "../support/fake-multica.js";
import {
	LOCAL,
	PHONE,
	TEXT_REQUEST,
	boxOf,
	changeButton,
	chooseWorkspace,
	commentOnArea,
	commentOnElement,
	commentOnText,
	commentToggle,
	drag,
	expect,
	interceptAnswers,
	isUncovered,
	markedText,
	quoteWithKey,
	selectText,
	sendSheet,
	resize,
	test,
} from "./extension.js";
import { showsMark } from "./pixels.js";

const panel = (page: Page) => page.getByRole("region", { name: "Remarks" });
const rows = (page: Page) => panel(page).getByRole("listitem");
const otherSide = (page: Page) => page.getByRole("button", { name: "Move to the other side" });

test.beforeEach(async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await commentOnArea(page, { height: 60, width: 90, x: 30, y: 200 }, "Too empty");
});

test("lists each remark with its comment and its quote or image", async ({ page }) => {
	const toggle = page.getByRole("button", { name: "Remarks 2" });
	await expect(toggle).toHaveAttribute("aria-expanded", "false");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-expanded", "true");

	const items = page.getByRole("region", { name: "Remarks" }).getByRole("listitem");
	await expect(items).toHaveCount(2);
	await expect(items.nth(0)).toContainText("2 for 1");
	await expect(items.nth(0)).toContainText("Wrong price");
	await expect(items.nth(1)).toContainText("Too empty");
	// Twice the area's size, since the tests' screen has 2 pixels for each CSS pixel.
	const image = items.nth(1).getByRole("img", { name: "Screenshot" });
	await expect(image).toHaveJSProperty("width", 180);
	await expect(image).toHaveJSProperty("height", 120);

	await toggle.click();
	await expect(page.getByRole("region", { name: "Remarks" })).toHaveCount(0);
});

test("scrolls to a remark's mark, and makes it stand out", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 2" }).click();
	const items = page.getByRole("region", { name: "Remarks" }).getByRole("listitem");
	for (const index of [0, 1]) {
		await page.evaluate(() => scrollTo(0, 1500));
		await items.nth(index).getByRole("button").first().click();
		expect(await page.evaluate(() => scrollY)).toBeLessThan(200);
	}
	await expect(page.locator("button.pin.current")).toHaveText("2");
	await items.nth(0).getByRole("button").first().click();
	expect((await markedText(page)).current).toEqual(["2 for 1"]);
	await expect(page.locator(".area-marks .current")).toHaveCount(0);
});

test("scrolls to marks far to the side, and deep in a tall paragraph", async ({ page }) => {
	await page.evaluate(() => {
		const main = document.querySelector("main");
		main?.style.setProperty("width", "6000px");
		main?.insertAdjacentHTML(
			"beforeend",
			`<p id="wide" style="white-space:nowrap">${"word ".repeat(600)}WideEnd</p>
			<p id="tall" style="width:200px">${"word ".repeat(1500)}TallEnd</p><div style="height:1000px"></div>`,
		);
		scrollTo(2500, 300);
	});
	await commentOnArea(page, { height: 100, width: 200, x: 300, y: 200 }, "Far right");
	for (const [selector, words] of [
		["#wide", "WideEnd"],
		["#tall", "TallEnd"],
	] as const) {
		await selectText(page, selector, words);
		await quoteWithKey(page);
		await page.keyboard.type(words);
		await page.keyboard.press("Meta+Enter");
		await expect(page.getByRole("textbox")).toHaveCount(0);
	}
	await page.getByRole("button", { name: "Remarks 5" }).click();
	const items = page.getByRole("region", { name: "Remarks" }).getByRole("listitem");
	const select = async (index: number) => {
		await page.evaluate(() => scrollTo(0, 0));
		await items.nth(index).getByRole("button").first().click();
	};
	await select(2);
	await expect(page.locator(".area-marks .current")).toBeInViewport({ ratio: 1 });
	for (const index of [3, 4]) {
		await select(index);
		const place = await page.evaluate(() => {
			const [mark] = CSS.highlights.get("multica-review-current") ?? [];
			const words = document.createRange();
			if (mark) {
				words.setStart(mark.startContainer, mark.startOffset);
				words.setEnd(mark.endContainer, mark.endOffset);
			}
			const { left, top } = words.getBoundingClientRect();
			return {
				isInHeight: top > 0 && top < innerHeight - 76,
				isInWidth: left > 0 && left < innerWidth,
			};
		});
		expect(place).toEqual({ isInHeight: true, isInWidth: true });
	}
});

test("shows what another tab changed, once this one is looked at again", async ({ page }) => {
	await page.evaluate((request) => toBackground(request), TEXT_REQUEST);
	await expect(page.getByRole("button", { name: "Remarks 2" })).toBeVisible();
	await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
	await expect(page.getByRole("button", { name: "Remarks 3" })).toBeVisible();
});

test("a text mark stays painted through a capture, a selection and a redraw nearby", async ({
	page,
}) => {
	await page.evaluate(() => getSelection()?.removeAllRanges());
	expect(await showsMark(page)).toBe(true);
	await page.getByRole("button", { name: "Remarks 2" }).click();
	const items = page.getByRole("region", { name: "Remarks" }).getByRole("listitem");
	await items.nth(0).getByRole("button").first().click();
	await expect.poll(() => showsMark(page)).toBe(false);
	await items.nth(1).getByRole("button").first().click();
	expect(await showsMark(page)).toBe(true);
	await page.evaluate(() => document.querySelector("main")?.append("More text"));
	await page.waitForTimeout(700);
	expect(await showsMark(page)).toBe(true);
	await page.getByRole("button", { name: "Delete remark 2" }).click();
	await expect(items).toHaveCount(1);
	expect(await showsMark(page)).toBe(true);
});

test("an area's mark stays over its place when the page scrolls", async ({ page }) => {
	const mark = page.locator(".area-marks .crop");
	expect(await mark.boundingBox()).toMatchObject({ height: 60, width: 90, x: 30, y: 200 });
	await page.evaluate(() => scrollTo(0, 120));
	await expect.poll(async () => (await mark.boundingBox())?.y).toBe(80);
});

test("a click in the interface doesn't reach the page's own listeners", async ({ page }) => {
	await page.evaluate(() => {
		Object.assign(globalThis, { clicks: 0 });
		for (const type of ["click", "mousedown", "pointerdown"]) {
			document.addEventListener(type, () => {
				Object.assign(globalThis, { clicks: 1 });
			});
		}
	});
	await page.getByRole("button", { name: "Remarks 2" }).click();
	expect(await page.evaluate("clicks")).toBe(0);
});

test("docks at the window's full height on each side, and keeps its side after a reload", async ({
	page,
}) => {
	const { height, width } = page.viewportSize() ?? { height: 0, width: 0 };
	await page.getByRole("button", { name: "Remarks 2" }).click();
	const right = { height, width: 340, x: width - 340, y: 0 };
	const left = { ...right, x: 0 };
	expect(await panel(page).boundingBox()).toEqual(right);
	await otherSide(page).click();
	expect(await panel(page).boundingBox()).toEqual(left);
	// The toolbar stays in what the panel leaves free.
	expect((await boxOf(page, ".toolbar")).x).toBeGreaterThan(340);
	await page.reload();
	await expect(panel(page)).toBeVisible();
	expect(await panel(page).boundingBox()).toEqual(left);
	await otherSide(page).click();
	expect(await panel(page).boundingBox()).toEqual(right);
});

test("a drag on its header takes it to the side where it's let go", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 2" }).click();
	const heading = panel(page).getByRole("heading", { name: "Remarks" });
	const grab = async (to: number) => {
		const { height, x, y } = (await heading.boundingBox()) ?? { height: 0, x: 0, y: 0 };
		await drag(page, { x: x + 40, y: y + height / 2 }, { x: to, y: 300 });
	};
	await grab(1000);
	expect((await panel(page).boundingBox())?.x).toBe(940);
	await grab(200);
	expect((await panel(page).boundingBox())?.x).toBe(0);
	await grab(900);
	expect((await panel(page).boundingBox())?.x).toBe(940);
});

test("a drag on its header changes nothing at a phone's width", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 2" }).click();
	await resize(page, PHONE);
	const before = await boxOf(page, ".panel");
	const { height, width, x, y } = await boxOf(page, ".panel h2");
	await drag(page, { x: x + width - 20, y: y + height / 2 }, { x: x + 20, y: y + height / 2 });
	expect(await boxOf(page, ".panel")).toEqual(before);
	await resize(page, { height: 720, width: 1280 });
	expect((await boxOf(page, ".panel")).x).toBe(940);
});

/** Adds three remarks down the middle of a long page, where the Send sheet opens. */
async function commentDownTheMiddle(page: Page) {
	await page.evaluate(() => {
		document.body.style.cssText = "position: relative; margin: 0; min-height: 3000px";
		for (const index of [0, 1, 2]) {
			const block = document.createElement("div");
			block.id = `middle-${index}`;
			block.style.cssText = `position: absolute; top: ${900 + index * 500}px; left: 430px; width: 90px; height: 40px`;
			block.textContent = "Block";
			document.body.append(block);
		}
	});
	for (const index of [0, 1, 2]) {
		await selectText(page, `#middle-${index}`, "Block");
		await quoteWithKey(page);
		await page.keyboard.type(`Block ${index}`);
		await page.keyboard.press("Meta+Enter");
		await expect(page.getByRole("textbox")).toHaveCount(0);
	}
}

/** Steps through all five remarks, and checks that each one's pin shows whole. */
async function expectPinsInSight(page: Page) {
	const pin = page.locator("button.pin.current");
	for (const number of [1, 2, 3, 4, 5]) {
		await page.keyboard.press("ArrowDown");
		await expect(pin).toHaveText(String(number));
		expect(await isUncovered(pin), `pin ${number}`).toBe(true);
	}
}

for (const [size, height] of [
	["over", 720],
	["beside", 480],
] as const) {
	test(`each arrow press leaves the pin uncovered with room ${size} the Send sheet`, async ({
		page,
	}) => {
		await commentDownTheMiddle(page);
		await chooseWorkspace(page, "Studio");
		await page.getByRole("button", { name: "Remarks 5" }).click();
		await resize(page, { height, width: 1280 });
		await panel(page).focus();
		await expectPinsInSight(page);
		await expect(sendSheet(page)).toBeVisible();
		if (size === "over") {
			// What the last one is about shows too.
			const block = await boxOf(page, "#middle-2");
			expect(block.y).toBeGreaterThan(0);
			expect(block.y + block.height).toBeLessThan((await boxOf(page, ".sheet")).y);
		}
	});
}

test("each arrow press leaves the pin uncovered after a refused send", async ({
	extension,
	page,
}) => {
	await commentDownTheMiddle(page);
	await chooseWorkspace(page, "Studio");
	await page.keyboard.press("Escape");
	extension.multica.failures.set("createChat", UNREACHABLE);
	await page.getByRole("button", { name: "Send 5 to Triager" }).click();
	await expect(sendSheet(page)).toContainText(UNREACHABLE.message);
	await page.getByRole("button", { name: "Remarks 5" }).click();
	await expectPinsInSight(page);
});

test("a pin under the Send sheet moves out from under it, and back once it closes", async ({
	page,
}) => {
	await resize(page, PHONE);
	const pins = page.locator("button.pin");
	await page.evaluate(() => {
		document.body.style.paddingTop = "500px";
	});
	await expect.poll(async () => (await pins.first().boundingBox())?.y).toBeGreaterThan(500);
	const before = await pins.first().boundingBox();
	await chooseWorkspace(page, "Studio");
	for (const pin of await pins.all()) {
		await expect.poll(() => isUncovered(pin)).toBe(true);
	}
	await changeButton(page).click();
	await expect.poll(() => pins.first().boundingBox()).toEqual(before);
});

test("a pin stays clear of Undo", async ({ page }) => {
	await commentDownTheMiddle(page);
	await page.getByRole("button", { name: "Remarks 5" }).click();
	await page.evaluate(() => {
		document.body.style.minHeight = "0";
		document.body.style.height = "1950px";
	});
	await page.getByRole("button", { name: "Delete remark 1" }).click();
	await expect(rows(page)).toHaveCount(4);
	await rows(page).nth(3).getByRole("button").first().click();
	await expect(page.locator(".undo")).toBeVisible();
	expect(await isUncovered(page.locator("button.pin.current"))).toBe(true);
});

test("a pin stays clear of a notice", async ({ page }) => {
	await commentOnElement(page, "#buy", "Too small");
	await commentToggle(page).click();
	await interceptAnswers(page, "deleteRemark", { failure: "It can't be deleted now." });
	await page.getByRole("button", { name: "Remarks 3" }).click();
	await page.getByRole("button", { name: "Delete remark 3" }).click();
	const notice = page.locator(".notice");
	await expect(notice).toBeVisible();
	const { height, width, x, y } = await boxOf(page, ".notice");
	await page.locator("#buy").evaluate(
		(buy, style) => {
			buy.style.cssText = style;
		},
		`position: fixed; left: ${x + width / 2}px; top: ${y + height / 2}px`,
	);
	// Longer than the interface's half-second check, which follows the button.
	await page.waitForTimeout(800);
	await expect(notice).toBeVisible();
	expect(await isUncovered(page.locator("button.pin").filter({ hasText: "3" }))).toBe(true);
});

for (const [size, viewport] of [
	["a desktop", { height: 720, width: 1280 }],
	["a phone", PHONE],
] as const) {
	for (const side of ["right", "left"]) {
		test(`each arrow press leaves the pin in view and uncovered, on ${size} with the panel on the ${side}`, async ({
			page,
		}) => {
			await page.evaluate(() => {
				const places = ["top: 700px; left: 8px", "top: 1300px; right: 0", "bottom: 0; left: 45%"];
				document.body.style.cssText = "position: relative; margin: 0";
				for (const [index, place] of places.entries()) {
					const block = document.createElement("div");
					block.id = `block-${index}`;
					block.style.cssText = `position: absolute; width: 90px; height: 40px; ${place}`;
					block.textContent = "Block";
					document.body.append(block);
				}
			});
			// The last one ends up behind the toolbar, where only a selection reaches it.
			for (const index of [0, 1, 2]) {
				await selectText(page, `#block-${index}`, "Block");
				await quoteWithKey(page);
				await page.keyboard.type(`Block ${index}`);
				await page.keyboard.press("Meta+Enter");
				await expect(page.getByRole("textbox")).toHaveCount(0);
			}
			await page.getByRole("button", { name: "Remarks 5" }).click();
			if (side === "left") {
				await otherSide(page).click();
			}
			await resize(page, viewport);
			await panel(page).focus();
			const step = async (key: string, number: number) => {
				await page.keyboard.press(key);
				await expect(
					rows(page)
						.nth(number - 1)
						.getByRole("button")
						.first(),
				).toBeFocused();
				const pin = page.locator("button.pin.current");
				await expect(pin).toHaveText(String(number));
				expect(await isUncovered(pin), `pin ${number}`).toBe(true);
				if (number === 3 || number === 4) {
					// What it's about shows too, above the toolbar and a phone's sheet.
					const block = await boxOf(page, `#block-${number - 3}`);
					const below = await boxOf(page, size === "a phone" ? ".panel" : ".toolbar");
					expect(block.y).toBeGreaterThan(0);
					expect(block.y + block.height).toBeLessThan(below.y);
				}
			};
			for (const number of [1, 2, 3, 4, 5]) {
				await step("ArrowDown", number);
			}
			for (const number of [4, 3, 2, 1]) {
				await step("ArrowUp", number);
			}
		});
	}
}

test("a row of another page opens that page, and selects its remark there once", async ({
	page,
}) => {
	await page.getByRole("button", { name: "Remarks 2" }).click();
	await page.goto(`${LOCAL}?page=2`);
	await expect(panel(page)).toContainText("Press C, then click anything on the page.");
	await rows(page).filter({ hasText: "Too empty" }).getByRole("button").first().click();
	await expect(page).toHaveURL(LOCAL);
	await expect(page.locator("button.pin.current")).toHaveText("2");
	await expect(rows(page).nth(1).getByRole("button").first()).toHaveAttribute(
		"aria-current",
		"true",
	);
	await page.reload();
	await expect(page.locator("button.pin")).toHaveCount(2);
	await page.waitForTimeout(700);
	await expect(page.locator("button.pin.current")).toHaveCount(0);
});

test("a row of another page of an app waits until the app has drawn it", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 2" }).click();
	await page.goto(`${LOCAL}?page=2`);
	await page.addInitScript(() => {
		addEventListener("DOMContentLoaded", () => {
			const offer = document.querySelector("#offer");
			const main = document.querySelector("main");
			offer?.remove();
			setTimeout(() => {
				main?.insertAdjacentHTML("beforeend", '<div style="height:1200px"></div>');
				main?.append(offer ?? "");
			}, 1200);
		});
	});
	await rows(page).filter({ hasText: "Wrong price" }).getByRole("button").first().click();
	await expect(page.locator("button.pin.current")).toHaveText("1");
	expect(await page.evaluate(() => scrollY)).toBeGreaterThan(400);
});
