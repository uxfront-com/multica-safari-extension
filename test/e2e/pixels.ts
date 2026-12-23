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
