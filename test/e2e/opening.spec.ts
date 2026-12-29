import { drawArea, expect, LOCAL, reviewOf, test } from "./extension.js";
import { pixelsOf } from "./pixels.js";
import { WHOLE_WINDOW } from "./whole-window.js";

const ORIGIN = "http://localhost:4319";
const REMARKS = Array.from({ length: 30 }, (_, index) => ({
	address: LOCAL,
	area: { height: 100, width: 100, x: 0, y: 0 },
	comment: "Look",
	id: `s${index}`,
	kind: "area",
	picture: "whole",
}));

/** Holds the encoding of each picture wider than a preview, until the test lets go. */
const HOLD = `{
	const { convertToBlob } = OffscreenCanvas.prototype;
	const released = new Promise((resolve) => { globalThis.release = resolve; });
	OffscreenCanvas.prototype.convertToBlob = async function (options) {
		if (this.width > 680) {
			await released;
		}
		return convertToBlob.call(this, options);
	};
}`;

test.use(WHOLE_WINDOW);

test("opens a comment with its screenshot before the full picture is ready", async ({
	extension,
	page,
}) => {
	const background = page
		.context()
		.pages()
		.find((each) => each !== page);
	await background?.evaluate(HOLD);
	await page.goto(LOCAL);
	await extension.clickButton();
	await drawArea(page, { height: 1331, width: 3198, x: 1, y: 1 });
	const box = page.getByRole("textbox", { name: "Comment on the area" });
	await expect(box).toBeFocused();
	const drawn = () =>
		page.locator(".composer canvas").evaluate((canvas: HTMLCanvasElement) => {
			const { height, width } = canvas;
			const middle = canvas.getContext("2d")?.getImageData(width / 2, height / 2, 1, 1);
			return { height, isDrawn: middle?.data[3] === 255, width };
		});
	await expect.poll(drawn).toEqual({ height: 283, isDrawn: true, width: 680 });
	await box.fill("Too wide");
	await page.keyboard.press("Meta+Enter");
	await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
	expect((await reviewOf(page)).remarks).toEqual([]);
	await background?.evaluate("release()");
	await expect(box).toHaveCount(0);
	const [remark] = (await reviewOf(page)).remarks;
	const reply = await page.evaluate(
		(id) => toBackground<string>({ id, type: "image" }),
		remark?.id,
	);
	expect(await pixelsOf(page, reply.ok ? reply.value : "")).toMatchObject({
		height: 2662,
		width: 6396,
	});
});

test.describe("with 30 saved screenshots", () => {
	test.use({
		stored: {
			[`settings:${ORIGIN}`]: { isFolded: false, side: "right", toolbar: "center" },
			[`site:${ORIGIN}`]: { remarks: REMARKS, send: { phase: "idle" }, titles: {} },
		},
	});

	test("the panel holds no full-size screenshot", async ({ extension, page }) => {
		test.setTimeout(90_000);
		await page.goto(LOCAL);
		const image = (await page.screenshot({ scale: "device" })).toString("base64");
		const background = page
			.context()
			.pages()
			.find((each) => each !== page);
		await background?.evaluate(
			([png, ids]) =>
				browser.storage.local.set(Object.fromEntries(ids.map((id) => [`image:${id}`, png]))),
			[image, REMARKS.map(({ id }) => id)] as const,
		);
		await extension.clickButton();
		const canvases = page.getByRole("region", { name: "Remarks" }).locator("canvas");
		const held = () =>
			canvases.evaluateAll((all: Array<HTMLCanvasElement>) =>
				// A canvas is 300 pixels wide until it's drawn.
				all.flatMap(({ height, width }) => (width === 300 ? [] : [width * height * 4])),
			);
		await expect.poll(async () => (await held()).length, { timeout: 60_000 }).toBe(30);
		const bytes = (await held()).reduce((sum, each) => sum + each, 0);
		expect(bytes).toBeLessThanOrEqual(5_000_000);
	});
});
