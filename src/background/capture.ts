import type { Area, Size } from "../shared/messages.js";
import { Failure } from "./failure.js";

/**
 * The largest screenshot, in bytes. WebKit refuses a message over 64 MiB between the extension's scripts, base64
 * adds a third, and the rest of the remark needs some room.
 */
const LARGEST = 47 * 1024 * 1024;

/** Twice the size the panel shows a screenshot at, for a display with 2 pixels for each CSS pixel. */
const THUMBNAIL: Size = { height: 88, width: 112 };

export function assertFits(bytes: number): void {
	if (bytes > LARGEST) {
		throw new Failure(
			"picture_too_large",
			"The screenshot is too large to send. Choose a smaller part of the page.",
		);
	}
}

/**
 * Turns an area in CSS pixels into one in the capture's own pixels, kept within the image.
 * The scale is the image's width over the page's visible width: 2 on a Retina display.
 */
export function cropArea(
	area: Area,
	viewportWidth: number,
	image: { width: number; height: number },
): Area {
	const scale = image.width / viewportWidth;
	const clamp = (value: number, limit: number) =>
		Math.min(Math.max(Math.round(value * scale), 0), limit);
	const x = clamp(area.x, image.width);
	const y = clamp(area.y, image.height);
	const width = clamp(area.x + area.width, image.width) - x;
	const height = clamp(area.y + area.height, image.height) - y;
	if (!(width > 0 && height > 0)) {
		throw new Failure("empty_area", "The area is empty. Draw it again.");
	}
	return { height, width, x, y };
}

/** The left part of an image that fills a size without stretching, as the panel shows a screenshot. */
export function coverArea(image: Size, size: Size): Area {
	const scale = Math.max(size.width / image.width, size.height / image.height);
	const width = size.width / scale;
	const height = size.height / scale;
	return { height, width, x: 0, y: (image.height - height) / 2 };
}

/** Decodes an image, given as a `data:` URL. Close it once it's drawn, since a whole window takes 68 MB. */
export async function decodeImage(dataUrl: string): Promise<ImageBitmap> {
	const response = await fetch(dataUrl);
	return createImageBitmap(await response.blob());
}

/** Draws a part of an image at a size, and returns it as a PNG in base64. It's done with the image at once. */
export async function drawPart(image: ImageBitmap, part: Area, size: Size): Promise<string> {
	const canvas = new OffscreenCanvas(size.width, size.height);
	const context = canvas.getContext("2d");
	if (!context) {
		throw new Failure("capture_failed", "Safari couldn't draw the screenshot.");
	}
	context.imageSmoothingQuality = "high";
	context.drawImage(
		image,
		part.x,
		part.y,
		part.width,
		part.height,
		0,
		0,
		canvas.width,
		canvas.height,
	);
	const png = await canvas.convertToBlob({ type: "image/png" });
	assertFits(png.size);
	return toBase64(new Uint8Array(await png.arrayBuffer()));
}

/** Makes the panel's small picture of a screenshot. Both are PNGs in base64. */
export async function makeThumbnail(pngBase64: string): Promise<string> {
	const image = await decodeImage(`data:image/png;base64,${pngBase64}`);
	try {
		return await drawPart(image, coverArea(image, THUMBNAIL), THUMBNAIL);
	} finally {
		image.close();
	}
}

function toBase64(bytes: Uint8Array): string {
	// A call takes a limited number of arguments, so a large image goes through in slices.
	const SLICE = 0x80_00;
	let binary = "";
	for (let start = 0; start < bytes.length; start += SLICE) {
		binary += String.fromCharCode(...bytes.subarray(start, start + SLICE));
	}
	return btoa(binary);
}
