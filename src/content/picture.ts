import { button, drawImage, element } from "./dom.js";

const emptyScreenshot = () => element("canvas", { ariaLabel: "Screenshot", role: "img" });

/** A canvas that fills in once its screenshot is read. */
export function screenshot(
	read: () => Promise<string>,
	failed: (error: unknown) => void,
): HTMLCanvasElement {
	const canvas = emptyScreenshot();
	read()
		.then((image) => drawImage(canvas, image))
		.catch(failed);
	return canvas;
}

/** A canvas for a screenshot that's read already. It has its full size from the start. */
export function readyScreenshot(
	pngBase64: string,
	failed: (error: unknown) => void,
): HTMLCanvasElement {
	const canvas = emptyScreenshot();
	drawImage(canvas, pngBase64).catch(failed);
	return canvas;
}

/** Shows one screenshot at its full size, over everything. */
export function createPictureView() {
	const holder = element("div", { className: "full" });
	const view = element("dialog", { ariaLabel: "Screenshot", className: "picture-view" });
	const close = () => view.close();
	view.append(button({}, close, "Close"), holder);
	return {
		close,
		element: view,
		isOpen: () => view.open,
		open(read: () => Promise<string>, failed: (error: unknown) => void) {
			holder.replaceChildren(
				screenshot(read, (error) => {
					close();
					failed(error);
				}),
			);
			view.showModal();
		},
	};
}
