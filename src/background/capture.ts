import type { Area } from "../shared/messages.js";
import { Failure } from "./failure.js";

/**
 * The largest screenshot, in bytes. WebKit refuses a message over 64 MiB between the extension's scripts, base64
 * adds a third, and the rest of the remark needs some room.
 */
const LARGEST = 47 * 1024 * 1024;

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

/** Crops a capture, given as a `data:` URL, and returns the area as a PNG in base64. */
export async function cropImage(
	dataUrl: string,
	area: Area,
	viewportWidth: number,
): Promise<string> {
	const capture = await fetch(dataUrl);
	const image = await createImageBitmap(await capture.blob());
	const crop = cropArea(area, viewportWidth, image);
	const canvas = new OffscreenCanvas(crop.width, crop.height);
	const context = canvas.getContext("2d");
	if (!context) {
		throw new Failure("capture_failed", "Safari couldn't crop the screenshot.");
	}
	context.drawImage(image, -crop.x, -crop.y);
	const png = await canvas.convertToBlob({ type: "image/png" });
	assertFits(png.size);
	return toBase64(new Uint8Array(await png.arrayBuffer()));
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
