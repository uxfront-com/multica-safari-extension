import { clamp } from "./comment-mode.js";

/** The space between a box and what it's beside, and between it and the edge of what's free. */
const GAP = 8;

/** Puts a box under a rectangle, or over it when there's no room, and always in the free part of the window. */
export function placeUnder(box: HTMLElement, { bottom, left, top }: DOMRect, free: DOMRect): void {
	const above = top - GAP - box.offsetHeight;
	const below = bottom + GAP;
	const isOver = below > free.bottom - GAP - box.offsetHeight && above >= free.top + GAP;
	placeAt(box, left, isOver ? above : below, free);
}

/** Puts a box to the right of a rectangle, or to its left when there's no room. */
export function placeAside(box: HTMLElement, { left, right, top }: DOMRect, free: DOMRect): void {
	const before = left - GAP - box.offsetWidth;
	const after = right + GAP;
	const isBefore = after + box.offsetWidth > free.right - GAP && before >= free.left + GAP;
	placeAt(box, isBefore ? before : after, top, free);
}

function placeAt(box: HTMLElement, x: number, y: number, free: DOMRect): void {
	const { offsetHeight, offsetWidth } = box;
	const left = free.left + clamp(x - free.left, free.width - offsetWidth - GAP);
	const top = free.top + clamp(y - free.top, free.height - offsetHeight - GAP);
	// A box larger than what's free goes over the rest of the interface, and never out of the window.
	const start = Math.min(free.left + GAP, Math.max(GAP, innerWidth - offsetWidth - GAP));
	box.style.left = `${Math.max(start, left)}px`;
	box.style.top = `${Math.max(GAP, top)}px`;
}
