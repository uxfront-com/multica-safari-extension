import type { Area } from "../shared/messages.js";
import { isElement } from "./dom.js";

/** What a remark is about, found on the page. An area counts from the top left of the page. */
export type Place =
	| { kind: "area"; area: Area }
	| { kind: "element"; element: Element }
	| { kind: "text"; range: Range };

/** What a picture shows around an element or a quote, and what's left free around one that fills the window. */
const MARGIN = 16;
/** Layout gives fractions of a pixel, so a smaller difference isn't one. */
const SLACK = 1;

/** Where a place is on screen now, also when it's scrolled out of sight. */
export function boxOf(place: Place): DOMRect {
	switch (place.kind) {
		case "area": {
			const { height, width, x, y } = place.area;
			return new DOMRect(x - scrollX, y - scrollY, width, height);
		}
		case "element":
			return place.element.getBoundingClientRect();
		case "text":
			return place.range.getBoundingClientRect();
	}
}

export const isEmpty = ({ height, width }: DOMRect) => height <= 0 || width <= 0;

export const windowBox = () => new DOMRect(0, 0, innerWidth, innerHeight);

export function overlapOf(one: DOMRect, other: DOMRect): DOMRect {
	const x = Math.max(one.left, other.left);
	const y = Math.max(one.top, other.top);
	return new DOMRect(
		x,
		y,
		Math.max(0, Math.min(one.right, other.right) - x),
		Math.max(0, Math.min(one.bottom, other.bottom) - y),
	);
}

/** The part of a place's box that no scrolling part of the page cuts off. */
export function uncutBoxOf(place: Place, box = boxOf(place)): DOMRect {
	const from = place.kind === "area" ? null : elementIn(place);
	if (!from) {
		return box;
	}
	let uncut = box;
	// A quote's own block can be the part that scrolls.
	let at: Element | null = place.kind === "text" ? from : from.parentElement;
	let { position } = getComputedStyle(from);
	for (; at && at !== document.body && at !== document.documentElement; at = at.parentElement) {
		if (position === "fixed") {
			break;
		}
		const styles = getComputedStyle(at);
		// An element with an absolute position is only cut by what it's positioned in.
		if (position === "absolute" && styles.position === "static") {
			continue;
		}
		if (styles.overflow !== "visible") {
			uncut = overlapOf(uncut, at.getBoundingClientRect());
		}
		({ position } = styles);
	}
	return uncut;
}

/** Scrolls a place that fits in the window fully into view, by the least amount. */
export function bringIntoView(place: Place): void {
	const { height, width } = boxOf(place);
	const fits = height <= innerHeight && width <= innerWidth;
	if (!fits && !isEmpty(shownBoxOf(place))) {
		return;
	}
	if (place.kind === "element") {
		place.element.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
		return;
	}
	if (place.kind === "text" && isEmpty(shownBoxOf(place))) {
		elementOf(place.range)?.scrollIntoView({
			behavior: "instant",
			block: "nearest",
			inline: "nearest",
		});
	}
	const { bottom, left, right, top } = boxOf(place);
	scrollBy({
		behavior: "instant",
		left: leastMove(left, right, innerWidth),
		top: leastMove(top, bottom, innerHeight),
	});
}

/**
 * Scrolls a place to the middle of the part of the window that's free. One that's too large for it starts near its
 * top, where its pin is.
 */
export function bringToMiddle(place: Place, free: DOMRect): void {
	const around = place.kind === "area" ? null : elementIn(place);
	if (around && isFixed(around)) {
		return;
	}
	// The parts of the page that scroll on their own go first.
	around?.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" });
	const { height, left, right, top, width } = boxOf(place);
	const isInWidth = left >= free.left && right <= free.right;
	scrollBy({
		behavior: "instant",
		left: isInWidth ? 0 : moveToMiddle(left, width, free.left, free.width),
		top: moveToMiddle(top, height, free.top, free.height),
	});
}

function moveToMiddle(start: number, size: number, freeStart: number, freeSize: number): number {
	const seen = Math.min(size, Math.max(0, freeSize - 2 * MARGIN));
	return start + seen / 2 - (freeStart + freeSize / 2);
}

/** Whether no scroll moves an element. */
function isFixed(element: Element): boolean {
	for (let at: Element | null = element; at; at = at.parentElement) {
		if (getComputedStyle(at).position === "fixed") {
			return true;
		}
	}
	return false;
}

function leastMove(start: number, end: number, limit: number): number {
	if (start < 0) {
		return start;
	}
	return end > limit ? Math.min(end - limit, start) : 0;
}

/** What a picture of a place takes in, on screen, and whether that leaves out some of the place. */
export function pictureArea(place: Place) {
	const whole = place.kind === "text" ? linesOf(place.range) : boxOf(place);
	const shown = shownBoxOf(place, whole);
	const { height, width, x, y } =
		place.kind === "area" ? shown : overlapOf(grown(shown), windowBox());
	return {
		area: { height, width, x, y },
		isPart: shown.width < whole.width - SLACK || shown.height < whole.height - SLACK,
	};
}

/** The part of a place that's in sight. */
export const shownBoxOf = (place: Place, box = boxOf(place)) =>
	overlapOf(uncutBoxOf(place, box), windowBox());

const grown = ({ height, width, x, y }: DOMRect) =>
	new DOMRect(x - MARGIN, y - MARGIN, width + 2 * MARGIN, height + 2 * MARGIN);

/** The full lines a quote is on, so its picture shows what it's part of. */
function linesOf(range: Range): DOMRect {
	const { height, y } = range.getBoundingClientRect();
	let block = elementOf(range);
	while (block?.parentElement && getComputedStyle(block).display.startsWith("inline")) {
		block = block.parentElement;
	}
	const { width, x } = (block ?? range).getBoundingClientRect();
	return new DOMRect(x, y, width, height);
}

/** The element that holds a whole range. */
export function elementOf({ commonAncestorContainer: container }: Range): Element | null {
	return isElement(container) ? container : container.parentElement;
}

const elementIn = (place: Exclude<Place, { kind: "area" }>) =>
	place.kind === "text" ? elementOf(place.range) : place.element;

/** Whether the page took away what a place was found in. */
export function isGone(place: Place): boolean {
	return place.kind === "element"
		? !place.element.isConnected
		: place.kind === "text" && place.range.collapsed;
}

/** The last line of a range, since a selection's own box spans all its lines. */
export function endOf(range: Range): DOMRect {
	const lines = [...range.getClientRects()].filter(({ width }) => width > 0);
	return lines.at(-1) ?? range.getBoundingClientRect();
}
