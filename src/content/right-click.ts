import { isElement } from "./dom.js";
import { elementOf } from "./place.js";

/** What "Comment on this" is about. */
export type Clicked =
	| { kind: "element"; element: Element }
	| { kind: "text"; range: Range }
	| undefined;

/**
 * Notes what a right-click is on. The browser then selects the word under it, so the selection a person made has
 * to be read before.
 */
export function noteRightClick(
	{ clientX, clientY }: MouseEvent,
	elementAt: (point: { x: number; y: number }) => Element | undefined,
): Clicked {
	const range = selectedText();
	const isOnRange = [...(range?.getClientRects() ?? [])].some(
		({ bottom, left, right, top }) =>
			clientX >= left && clientX <= right && clientY >= top && clientY <= bottom,
	);
	if (range && isOnRange) {
		return { kind: "text", range };
	}
	const element = elementAt({ x: clientX, y: clientY });
	return element && { element, kind: "element" };
}

/** What's selected, for a right-click from before review mode. One word can be the browser's own choice. */
export function clickedBefore(): Clicked {
	const range = selectedText();
	if (!range) {
		return undefined;
	}
	const element = /\S\s+\S/.test(range.toString()) ? null : elementOf(range);
	return element ? { element, kind: "element" } : { kind: "text", range };
}

export function selectedText(): Range | undefined {
	const selection = getSelection();
	const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
	return range && range.toString().trim() !== "" ? range.cloneRange() : undefined;
}

/** What the page has focused, unless that's the page itself or the interface. */
export function focusedElement(host: Element): HTMLElement | undefined {
	const focused = document.activeElement;
	return focused && focused !== host && focused !== document.body && isElement(focused)
		? focused
		: undefined;
}
