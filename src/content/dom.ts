type Child = Node | string;

/** Whether a node is an HTML element, and not a drawing's, a text or a document. */
export const isElement = (node: Node): node is HTMLElement =>
	"namespaceURI" in node && node.namespaceURI === "http://www.w3.org/1999/xhtml";

/** Makes an element with its properties and children. */
export function element<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	properties: Partial<HTMLElementTagNameMap[K]> = {},
	...children: Array<Child>
): HTMLElementTagNameMap[K] {
	const made = Object.assign(document.createElement(tag), properties);
	made.append(...children);
	return made;
}

/** A button that only a person can press: a page's script can make a click, but not a trusted one. */
export function button(
	properties: Partial<HTMLButtonElement>,
	press: () => void,
	...children: Array<Child>
): HTMLButtonElement {
	const made = element("button", { type: "button", ...properties }, ...children);
	made.addEventListener("click", (event) => {
		if (event.isTrusted) {
			press();
		}
	});
	return made;
}

/** Replaces what an element holds, and keeps the focus inside it when it was there. */
export function refill(container: HTMLElement, ...children: Array<Child>): void {
	const focused = container.querySelector<HTMLElement>(":focus");
	container.replaceChildren(...children);
	if (focused) {
		(container.contains(focused) ? focused : container).focus();
	}
}

/**
 * Draws a base64 PNG on a canvas. An `img` would need its data in an address, which a page's content
 * security policy can block.
 */
export async function drawImage(canvas: HTMLCanvasElement, pngBase64: string): Promise<void> {
	const bytes = Uint8Array.from(atob(pngBase64), (character) => character.charCodeAt(0));
	const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
	canvas.width = image.width;
	canvas.height = image.height;
	canvas.getContext("2d")?.drawImage(image, 0, 0);
	image.close();
}
