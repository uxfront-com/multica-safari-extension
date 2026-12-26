import { clamp } from "./comment-mode.js";

/** The space between a box and what it's beside. */
const GAP = 8;
/** The room the toolbar takes at the bottom. */
export const TOOLBAR_ROOM = 76;

/** Puts a box under a rectangle, or over it when there's no room, and always on screen. */
export function placeUnder(box: HTMLElement, { bottom, left, top }: DOMRect): void {
	const above = top - GAP - box.offsetHeight;
	const below = bottom + GAP;
	const isOver = below > innerHeight - TOOLBAR_ROOM - box.offsetHeight && above >= GAP;
	placeAt(box, left, isOver ? above : below);
}

/** Puts a box to the right of a rectangle, or to its left when there's no room. */
export function placeAside(box: HTMLElement, { left, right, top }: DOMRect): void {
	const before = left - GAP - box.offsetWidth;
	const after = right + GAP;
	const isBefore = after + box.offsetWidth > innerWidth - GAP && before >= GAP;
	placeAt(box, isBefore ? before : after, top);
}

function placeAt(box: HTMLElement, x: number, y: number): void {
	const { offsetHeight, offsetWidth } = box;
	box.style.left = `${Math.max(GAP, clamp(x, innerWidth - offsetWidth - GAP))}px`;
	box.style.top = `${Math.max(GAP, clamp(y, innerHeight - TOOLBAR_ROOM - offsetHeight))}px`;
}
