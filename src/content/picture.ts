import type { Size } from "../shared/messages.js";
import { button, drawImage, element } from "./dom.js";

/** A canvas that fills in once its screenshot is read. With a size, nothing around it moves when it does. */
export function screenshot(
	read: () => Promise<string>,
	failed: (error: unknown) => void,
	size?: Size,
): HTMLCanvasElement {
	const canvas = element("canvas", { ariaLabel: "Screenshot", role: "img", ...size });
	read()
		.then((image) => drawImage(canvas, image))
		.catch(failed);
	return canvas;
}

/** Shows one screenshot at its full size, over everything. */
export function createPictureView() {
	const holder = element("div", { className: "full" });
	const view = element("dialog", { ariaLabel: "Screenshot", className: "picture-view" });
	const close = () => view.close();
	view.append(button({}, close, "Close"), holder);
	view.addEventListener("close", () => {
		// The event comes a moment after, and another screenshot may be open by then.
		if (!view.open) {
			holder.replaceChildren();
		}
	});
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
