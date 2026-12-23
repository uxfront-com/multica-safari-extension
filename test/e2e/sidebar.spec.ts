import {
	commentOnArea,
	commentOnText,
	expect,
	LOCAL,
	markedText,
	selectText,
	test,
} from "./extension.js";
import { showsMark } from "./pixels.js";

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
	await expect(page.locator(".crop.current .number")).toHaveText("2");
	await items.nth(0).getByRole("button").first().click();
	expect((await markedText(page)).current).toEqual(["2 for 1"]);
	await expect(page.locator(".crop.current")).toHaveCount(0);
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
		await page.keyboard.press("Alt+KeyC");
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
	await expect(page.locator(".crop.current")).toBeInViewport({ ratio: 1 });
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
	await page.evaluate(() =>
		toBackground({ after: "", before: "", comment: "Elsewhere", quote: "Buy", type: "addText" }),
	);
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
	const mark = page.locator(".crop");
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
