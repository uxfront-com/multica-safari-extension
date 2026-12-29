import {
	PARTS,
	boxOf,
	commentToggle,
	drag,
	expect,
	reviewOf,
	selectText,
	startCommentMode,
	test,
} from "./extension.js";
import { farthestFrom, JPEG_SHIFT, pixelsOf } from "./pixels.js";

const SCROLLED = 260;

for (const [scale, type] of [
	[1, "png"],
	[2, "png"],
	[2, "jpeg"],
] as const) {
	test.describe(`at a pixel ratio of ${scale}, from a ${type}`, () => {
		test.use({ deviceScaleFactor: scale });

		for (const scrolled of [0, SCROLLED]) {
			test(`no picture holds the interface, scrolled by ${scrolled}`, async ({
				extension,
				page,
			}) => {
				extension.captureType = type;
				await page.goto(PARTS);
				await page.evaluate((top) => scrollTo(0, top), scrolled);
				await extension.clickButton();
				await page.getByRole("button", { name: "Remarks 0" }).click();
				await startCommentMode(page);
				const { x, y } = await boxOf(page, "#inner");
				const save = async (comment: string) => {
					await expect(page.getByRole("textbox", { name: /^Comment on/ })).toBeFocused();
					await page.keyboard.type(comment);
					await page.keyboard.press("Meta+Enter");
					await expect(page.getByRole("textbox", { name: /^Comment on/ })).toHaveCount(0);
				};
				// Each one is taken with the pins and the marks of the ones before on the same spot.
				await page.mouse.click(x + 150, y + 30);
				await save("element");
				await page.mouse.click(x + 150, y + 30);
				await save("the same element");
				await drag(page, { x: x + 100, y: y - 30 }, { x: x + 180, y: y + 40 });
				await save("area");
				await drag(page, { x: x + 2, y: y + 12 }, { x: x + 40, y: y + 12 });
				await save("quote");

				const { remarks } = await reviewOf(page);
				expect(remarks.map(({ kind, picture }) => `${kind} ${picture}`)).toEqual([
					"element whole",
					"element whole",
					"area whole",
					"text whole",
				]);
				const sizes = [];
				for (const { id } of remarks) {
					const reply = await page.evaluate(
						(image) => toBackground<string>({ id: image, type: "image" }),
						id,
					);
					const { colors, height, width } = await pixelsOf(page, reply.ok ? reply.value : "");
					expect(farthestFrom([255, 0, 0], colors)).toBeLessThanOrEqual(
						type === "jpeg" ? JPEG_SHIFT : 0,
					);
					sizes.push([width / scale, height / scale]);
				}
				// An element and a quote have a margin of 16 pixels. An area is what was drawn.
				expect(sizes).toEqual([
					[252, 92],
					[252, 92],
					[80, 70],
					[252, sizes[3]?.[1]],
				]);
				await expect(commentToggle(page)).toHaveAttribute("aria-pressed", "true");
			});
		}
	});
}

test("no picture holds the text the page has selected", async ({ extension, page }) => {
	await page.goto(PARTS);
	await extension.clickButton();
	await selectText(page, "#inner", "Red on red");
	await startCommentMode(page);
	const { x, y } = await boxOf(page, "#inner");
	await page.mouse.click(x + 150, y + 30);
	await page.getByRole("textbox", { name: "Comment on the element" }).fill("Too red");
	await page.keyboard.press("Meta+Enter");
	await expect.poll(async () => (await reviewOf(page)).remarks).toHaveLength(1);
	const [remark] = (await reviewOf(page)).remarks;
	const reply = await page.evaluate(
		(id) => toBackground<string>({ id, type: "image" }),
		remark?.id,
	);
	expect((await pixelsOf(page, reply.ok ? reply.value : "")).colors).toEqual(["255,0,0"]);
});

test("an element larger than the window gives a picture of the part that shows", async ({
	extension,
	page,
}) => {
	await page.goto(PARTS);
	await extension.clickButton();
	await startCommentMode(page);
	await page.mouse.click(900, 600);
	await page.getByRole("textbox", { name: "Comment on the element" }).fill("Too long");
	await page.keyboard.press("Meta+Enter");
	await expect
		.poll(async () => (await reviewOf(page)).remarks)
		.toMatchObject([{ picture: "part", selector: "body" }]);
});

test("an element that's half out of sight is scrolled into view for its picture", async ({
	extension,
	page,
}) => {
	await page.goto(PARTS);
	await extension.clickButton();
	await page.evaluate(() => {
		const { bottom } = document.querySelector("#target")?.getBoundingClientRect() ?? new DOMRect();
		scrollTo(0, bottom - 60);
	});
	await startCommentMode(page);
	const { x } = await boxOf(page, "#target");
	await page.mouse.click(x + 10, 20);
	await page.getByRole("textbox", { name: "Comment on the element" }).fill("All of it");
	await page.keyboard.press("Meta+Enter");
	await expect
		.poll(async () => (await reviewOf(page)).remarks)
		.toMatchObject([{ picture: "whole", selector: "#target" }]);
	expect((await boxOf(page, "#target")).y).toBeCloseTo(0, 0);
});
