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

/**
 * A button that only a person can press: a page's script can make a click, but not a trusted one. In Safari, the
 * Tab key passes a control without a tab index, unless the person changed a setting.
 */
export function button(
	properties: Partial<HTMLButtonElement>,
	press: () => void,
	...children: Array<Child>
): HTMLButtonElement {
	const made = element("button", { tabIndex: 0, type: "button", ...properties }, ...children);
	made.addEventListener("click", (event) => {
		if (event.isTrusted) {
			press();
		}
	});
	return made;
}

/**
 * Makes these an element's children. The ones it has already stay where they are, so they keep their focus and
 * how far they're scrolled. When what had the focus goes, the element takes it.
 */
export function refill(container: HTMLElement, ...children: Array<Node>): void {
	const focused = container.querySelector<HTMLElement>(":focus");
	const next = new Set(children);
	for (const child of Array.from(container.childNodes)) {
		if (!next.has(child)) {
			child.remove();
		}
	}
	for (const [index, child] of children.entries()) {
		const present = container.childNodes[index];
		if (present !== child) {
			container.insertBefore(child, present ?? null);
		}
	}
	if (focused && !focused.matches(":focus")) {
		(container.contains(focused) ? focused : container).focus();
	}
}

/** Where a PNG's header holds its width, which its height follows. Each is 4 bytes. */
const PNG_WIDTH_AT = 16;
const PNG_HEIGHT_AT = 20;

/**
 * Draws a base64 PNG on a canvas. An `img` would need its data in an address, which a page's content
 * security policy can block. The canvas has its size at once, so nothing around it moves when the drawing comes.
 */
export async function drawImage(canvas: HTMLCanvasElement, pngBase64: string): Promise<void> {
	const bytes = Uint8Array.from(atob(pngBase64), (character) => character.charCodeAt(0));
	const header = new DataView(bytes.buffer);
	canvas.width = header.getUint32(PNG_WIDTH_AT);
	canvas.height = header.getUint32(PNG_HEIGHT_AT);
	const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
	canvas.getContext("2d")?.drawImage(image, 0, 0);
	image.close();
}
