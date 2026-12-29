// What happens to a comment while its full picture is still being made.
import type { Page } from "@playwright/test";

import {
	drawArea,
	expect,
	interceptAnswers,
	LOCAL,
	quoteWithKey,
	reviewOf,
	selectText,
	test,
} from "./extension.js";

const FIELD = { name: "Comment on the area" };
const LATE = 1500;

const save = (page: Page) => page.getByRole("button", { name: "Save" });
const notice = (page: Page) => page.getByRole("alert").filter({ visible: true });
const saved = async (page: Page) => (await reviewOf(page)).remarks;

async function openArea(page: Page, comment: string) {
	await drawArea(page, { height: 100, width: 100, x: 50, y: 50 });
	await page.getByRole("textbox", FIELD).fill(comment);
}

test.beforeEach(async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
});

test("saves what's typed until the picture is there", async ({ page }) => {
	await interceptAnswers(page, "picture", { delay: LATE });
	await openArea(page, "Too");
	await page.keyboard.press("Meta+Enter");
	await expect(save(page)).toBeDisabled();
	await page.keyboard.type(" red");
	await expect(page.getByRole("textbox", FIELD)).toHaveCount(0);
	expect(await saved(page)).toMatchObject([{ comment: "Too red", picture: "whole" }]);
});

test("a comment that's discarded during its save isn't saved", async ({ page }) => {
	await interceptAnswers(page, "picture", { delay: LATE });
	await openArea(page, "Never mind");
	await page.keyboard.press("Meta+Enter");
	await page.getByRole("button", { name: "Cancel" }).click();
	await page.getByRole("button", { name: "Discard" }).click();
	await expect(page.getByRole("textbox", FIELD)).toHaveCount(0);
	await page.waitForTimeout(LATE + 500);
	expect(await saved(page)).toEqual([]);
	await expect(notice(page)).toHaveCount(0);
});

test("a comment whose page is left during its save is kept for that page", async ({ page }) => {
	await interceptAnswers(page, "picture", { delay: LATE });
	await openArea(page, "Of the article");
	await page.keyboard.press("Meta+Enter");
	await page.evaluate(() => history.pushState({}, "", "/other"));
	await expect(notice(page)).toHaveText(/^The page changed\. The comment/);
	await page.waitForTimeout(LATE);
	expect(await saved(page)).toEqual([]);
	await page.evaluate(() => history.back());
	await expect(page.getByRole("textbox", FIELD)).toHaveValue("Of the article");
});

test("a comment isn't saved on a page the app moved to as its picture came", async ({ page }) => {
	await page.evaluate(() => {
		const send = toBackground;
		Object.assign(globalThis, {
			toBackground: async (request: Parameters<typeof toBackground>[0]) => {
				const answer = await send(request);
				if (request.type === "picture") {
					await new Promise((resolve) => {
						setTimeout(resolve, 1000);
					});
					history.pushState({}, "", "/other");
				}
				return answer;
			},
		});
	});
	await openArea(page, "Of the article");
	await page.keyboard.press("Meta+Enter");
	await expect(notice(page)).toHaveText(/^The page changed\. The comment/);
	expect(await saved(page)).toEqual([]);
});

test("a picture that fails says why, and the remark is saved without it", async ({ page }) => {
	await interceptAnswers(page, "picture", { failure: "Too large." });
	await openArea(page, "Still said");
	await expect(notice(page)).toHaveText(/^This remark has no screenshot\. Too large\./);
	await page.keyboard.press("Meta+Enter");
	await expect(page.getByRole("textbox", FIELD)).toHaveCount(0);
	expect(await saved(page)).toMatchObject([{ comment: "Still said", picture: "none" }]);
	await expect(notice(page)).toHaveText(/^This remark has no screenshot\. Too large\./);
});

test("Save stays in place when the screenshot comes", async ({ page }) => {
	await interceptAnswers(page, "preview", { delay: LATE });
	await openArea(page, "Too red");
	const before = await save(page).boundingBox();
	const canvas = page.locator(".composer canvas");
	const isDrawn = () =>
		canvas.evaluate(
			(own: HTMLCanvasElement) => own.getContext("2d")?.getImageData(9, 9, 1, 1).data[3] === 255,
		);
	expect(await isDrawn()).toBe(false);
	await expect.poll(isDrawn).toBe(true);
	expect(await save(page).boundingBox()).toEqual(before);
});

test("a quote gets its picture, and asks for no preview", async ({ page }) => {
	await interceptAnswers(page, "preview", { failure: "Asked for a preview" });
	await selectText(page, "#offer", "2 for 1");
	await quoteWithKey(page);
	await page.keyboard.type("Wrong price");
	await page.keyboard.press("Meta+Enter");
	await expect.poll(() => saved(page)).toMatchObject([{ kind: "text", picture: "whole" }]);
	await expect(notice(page)).toHaveCount(0);
});

test("a full-size screenshot is let go once it closes", async ({ page }) => {
	await openArea(page, "Too red");
	await page.keyboard.press("Meta+Enter");
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await page.getByRole("button", { name: "Open the screenshot of remark 1" }).click();
	const full = page.locator(".picture-view canvas");
	await expect(full).toHaveJSProperty("width", 200);
	await page.getByRole("button", { name: "Close" }).click();
	await expect(full).toHaveCount(0);
});
