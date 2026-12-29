import type { Area, Size } from "../shared/messages.js";
import { cropArea, decodeImage, drawPart } from "./capture.js";
import { Failure } from "./failure.js";

/** A picture of the whole window, and the area of it that was asked for. */
interface Capture {
	area: Area;
	dataUrl: string;
	id: string;
	/** The decoded picture, from when it's first asked for. Decoding it sooner would hold up the comment. */
	image?: Promise<ImageBitmap>;
	viewportWidth: number;
}

/** The last capture of each tab, in memory only, from when Safari took it until its picture is read. */
export function createCaptures(newId: () => string) {
	const held = new Map<number, Capture>();

	function find(tabId: number, id: string): Capture {
		const capture = held.get(tabId);
		if (capture?.id !== id) {
			throw new Failure("capture_failed", "Safari no longer has the screenshot.");
		}
		return capture;
	}

	function drop(tabId: number) {
		const capture = held.get(tabId);
		held.delete(tabId);
		capture?.image?.then(
			(image) => image.close(),
			// Whoever asked for the image was told that it can't be decoded.
			() => {},
		);
	}

	/** Draws the area at a size, or at its full resolution. */
	async function draw(capture: Capture, size?: Size): Promise<string> {
		capture.image ??= decodeImage(capture.dataUrl);
		const image = await capture.image;
		const crop = cropArea(capture.area, capture.viewportWidth, image);
		return drawPart(image, crop, size ?? crop);
	}

	return {
		drop,
		/** Holds a capture, given as a `data:` URL, and returns its id. */
		hold(tabId: number, dataUrl: string, area: Area, viewportWidth: number): string {
			drop(tabId);
			const id = newId();
			held.set(tabId, { area, dataUrl, id, viewportWidth });
			return id;
		},
		/** The area at its full resolution. The capture is gone after it. */
		async picture(tabId: number, id: string): Promise<string> {
			const capture = find(tabId, id);
			try {
				return await draw(capture);
			} finally {
				// The tab may have taken another one meanwhile.
				if (held.get(tabId) === capture) {
					drop(tabId);
				}
			}
		},
		preview: async (tabId: number, id: string, size: Size): Promise<string> =>
			draw(find(tabId, id), size),
	};
}
