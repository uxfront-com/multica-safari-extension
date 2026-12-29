import type { Page } from "@playwright/test";

import type { SiteView } from "../../src/shared/messages.js";
import {
	LOCAL,
	commentOnArea,
	commentOnText,
	commentToggle,
	cover,
	drag,
	drawArea,
	expect,
	markedText,
	quoteWithKey,
	reviewOf,
	selectText,
	test,
} from "./extension.js";
import { farthestFrom, JPEG_SHIFT, pixelsOf } from "./pixels.js";

const FIELD = { name: "Comment on the area" };

/** Every saved area remark, with its screenshot. */
async function savedAreas(page: Page) {
	return page.evaluate(async () => {
		const reply = await toBackground<SiteView>({ type: "review" });
		const areas = reply.ok ? reply.value.remarks.filter((remark) => remark.kind === "area") : [];
		return Promise.all(
			areas.map(async (remark) => {
				const image = await toBackground<string>({ id: remark.id, type: "image" });
				return { ...remark, image: image.ok ? image.value : "" };
			}),
		);
	});
}

for (const [scale, type] of [
	[1, "png"],
	[2, "png"],
	[2, "jpeg"],
] as const) {
	test.describe(`at scale ${scale}, from a ${type}`, () => {
		test.use({ deviceScaleFactor: scale });

		test("saves exactly the area drawn on a scrolled page, without the interface", async ({
			extension,
			page,
		}) => {
			extension.captureType = type;
			await page.goto(LOCAL);
			// The target sits under the toolbar and the open sidebar, and holds marked text of its own colour.
			await page.evaluate(() => {
				const offer = document.querySelector<HTMLElement>("#offer");
				if (offer) {
					offer.style.cssText =
						"position:absolute; margin:0; left:100px; top:600px; width:1100px; height:600px; background:rgb(255,0,0); color:rgb(255,0,0)";
				}
				scrollTo(0, 500);
			});
			await extension.clickButton();
			await commentOnText(page, "2 for 1", "Wrong price");
			await page.getByRole("button", { name: "Remarks 1" }).click();
			await commentOnArea(page, { height: 580, width: 1080, x: 110, y: 110 }, "Too red");

			const [saved] = await savedAreas(page);
			expect(saved).toMatchObject({
				area: { height: 580, width: 1080, x: 110, y: 610 },
				comment: "Too red",
			});
			const { colors, height, width } = await pixelsOf(page, saved?.image ?? "");
			expect({ height, width }).toEqual({ height: 580 * scale, width: 1080 * scale });
			expect(farthestFrom([255, 0, 0], colors)).toBeLessThanOrEqual(
				type === "jpeg" ? JPEG_SHIFT : 0,
			);
			expect((await markedText(page)).marks).toEqual(["2 for 1"]);
			await expect(page.getByRole("region", { name: "Remarks" })).toBeVisible();
		});
	});
}

test("draws in any direction, and past the edge of the screen", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentToggle(page).click();
	await page.mouse.move(200, 150);
	await page.mouse.down();
	await page.mouse.move(-40, -30, { steps: 3 });
	await page.mouse.up();
	await page.getByRole("textbox", FIELD).fill("Corner");
	await page.getByRole("button", { name: "Save" }).click();
	await expect
		.poll(() => savedAreas(page))
		.toMatchObject([{ area: { height: 150, width: 200, x: 0, y: 0 } }]);
});

test("Escape cancels the drawing, in the middle of a drag too", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	const covered = cover(page);
	const start = commentToggle(page);
	await start.click();
	await expect(covered).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(covered).toHaveCount(0);

	await start.click();
	await page.mouse.move(50, 50);
	await page.mouse.down();
	await page.mouse.move(200, 200);
	await page.keyboard.press("Escape");
	await page.mouse.up();
	await expect(covered).toHaveCount(0);
	await expect(start).toBeFocused();
	await page.locator("#buy").click();
	await expect(page.locator("#buy")).toHaveText("Bought");
	expect(await savedAreas(page)).toEqual([]);
});

test("turning off during a capture leaves nothing behind", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	const captured = new Promise<void>((resolve) => {
		extension.duringCapture = async () => {
			await extension.clickButton();
			resolve();
		};
	});
	await drawArea(page, { height: 100, width: 100, x: 50, y: 50 });
	await captured;
	await expect(page.locator("multica-review")).toHaveCount(0);
	await page.waitForTimeout(500);
	expect(await page.evaluate(() => CSS.highlights.size)).toBe(0);
});

test("a capture that ends on the app's next page opens no comment there", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	extension.duringCapture = async () => {
		await page.evaluate(() => history.pushState({}, "", "/other"));
		await expect(page.locator("button.pin")).toHaveCount(0);
	};
	await drawArea(page, { height: 100, width: 100, x: 50, y: 50 });
	await expect(page.locator("button.pin")).toHaveCount(0);
	await page.waitForTimeout(300);
	await expect(page.getByRole("textbox", FIELD)).toHaveCount(0);
});

test("a drag that slipped is a click, and draws no area", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentToggle(page).click();
	await drag(page, { x: 300, y: 300 }, { x: 304, y: 303 });
	await expect(page.getByRole("textbox", { name: "Comment on the element" })).toBeVisible();
});

test("draws from the keyboard", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentToggle(page).focus();
	await page.keyboard.press("Enter");
	await page.keyboard.press("Shift+ArrowUp");
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("Shift+ArrowDown");
	await expect(page.getByRole("status")).toHaveText(
		"320 by 210 pixels, 470 from the left, 260 from the top",
	);
	await page.keyboard.press("Enter");
	await page.getByRole("textbox", FIELD).fill("By hand");
	await page.keyboard.press("Meta+Enter");
	await expect
		.poll(() => savedAreas(page))
		.toMatchObject([{ area: { height: 210, width: 320, x: 470, y: 260 } }]);
});

test("a capture that fails says why, and the comment opens without a picture", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	extension.tabIsActive = false;
	await drawArea(page, { height: 100, width: 100, x: 50, y: 50 });
	await expect(page.getByRole("alert").filter({ visible: true })).toHaveText(
		/^This remark has no screenshot\. Another tab came to the front/,
	);
	await expect(page.getByRole("textbox", FIELD)).toBeFocused();
	await page.keyboard.type("Still said");
	await page.keyboard.press("Meta+Enter");
	await expect
		.poll(async () => (await reviewOf(page)).remarks)
		.toMatchObject([{ comment: "Still said", picture: "none" }]);
});

test("what's typed before the comment opens goes in it, and doesn't move the page", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await drawArea(page, { height: 100, width: 100, x: 50, y: 50 });
	await page.keyboard.type("Too   far");
	await expect(page.getByRole("textbox", FIELD)).toBeFocused();
	await expect(page.getByRole("textbox", FIELD)).toHaveValue("Too   far");
	expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("starting to draw keeps a comment that's half written", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await quoteWithKey(page);
	await page.keyboard.type("Half");
	await commentToggle(page).click();
	const field = page.getByRole("textbox", { name: "Comment on the selected text" });
	await expect(field).toHaveValue("Half");
	await expect(field).toBeFocused();
	await expect(cover(page)).toHaveCount(0);
});

test("only a whole drag with the main button draws", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentToggle(page).click();
	const covered = cover(page);
	await page.mouse.move(100, 100);
	await page.mouse.down({ button: "right" });
	await page.mouse.move(300, 300);
	await page.mouse.up({ button: "right" });
	await expect(covered).toBeVisible();
	await page.mouse.move(100, 100);
	await page.mouse.down();
	await page.mouse.move(300, 300);
	await covered.dispatchEvent("pointercancel");
	await page.mouse.up();
	await page.waitForTimeout(300);
	await expect(covered).toBeVisible();
	await expect(page.getByRole("textbox", FIELD)).toHaveCount(0);
});
