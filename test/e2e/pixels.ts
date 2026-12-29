import type { Page } from "@playwright/test";

/** The size of a base64 PNG, and every colour in it. */
export function pixelsOf(page: Page, pngBase64: string) {
	return page.evaluate(async (image) => {
		const picture = new Image();
		picture.src = `data:image/png;base64,${image}`;
		await picture.decode();
		const canvas = document.createElement("canvas");
		canvas.width = picture.width;
		canvas.height = picture.height;
		const context = canvas.getContext("2d");
		context?.drawImage(picture, 0, 0);
		const pixels = context?.getImageData(0, 0, picture.width, picture.height).data ?? [];
		const colors = new Set<string>();
		for (let at = 0; at < pixels.length; at += 4) {
			colors.add([pixels[at], pixels[at + 1], pixels[at + 2]].join(","));
		}
		return { colors: [...colors], height: picture.height, width: picture.width };
	}, pngBase64);
}

/** What a JPEG at quality 95 may change in a color. Any part of the interface or a mark is much farther off. */
export const JPEG_SHIFT = 4;

/** How far the color that differs most is from the expected one, in the channel that differs most. */
export function farthestFrom(
	expected: readonly [number, number, number],
	colors: Array<string>,
): number {
	const distances = colors.map((color) => {
		const channels = color.split(",").map(Number);
		return Math.max(...expected.map((value, at) => Math.abs(value - (channels[at] ?? 0))));
	});
	return Math.max(...distances);
}

/** Whether the page shows a text mark, since a highlight can be listed and not painted. */
export async function showsMark(page: Page): Promise<boolean> {
	const clip = await page.evaluate(() => {
		const words = document.createRange();
		for (const mark of CSS.highlights.get("multica-review") ?? []) {
			words.setStart(mark.startContainer, mark.startOffset);
			words.setEnd(mark.endContainer, mark.endOffset);
		}
		const { height, width, x, y } = words.getBoundingClientRect();
		return { height, width, x, y };
	});
	const image = await page.screenshot({ clip });
	const { colors } = await pixelsOf(page, image.toString("base64"));
	return colors.includes("164,221,237");
}
