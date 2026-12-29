import type { Remark, Subject } from "../shared/messages.js";
import { clamp } from "./comment-mode.js";
import { button, element } from "./dom.js";
import { findElement, findElements } from "./element.js";
import { isEmpty, overlapOf, uncutBoxOf, windowBox } from "./place.js";
import type { Place } from "./place.js";
import { findQuote, readPage } from "./quote.js";
import type { TextMarks } from "./text-marks.js";

/** A pin's width and height. */
export const PIN = 24;
/** How far a pin's point reaches over the corner of what it's about. */
const REACH = 5;
/** What's left free between two pins, and between a pin and the window's edge. */
const SPACE = 4;
const STEP = PIN + SPACE;

interface Spot {
	x: number;
	y: number;
}

/** Where the interface covers the page, and the part of the window it leaves free. */
export interface Covers {
	free: DOMRect;
	parts: ReadonlyArray<DOMRect>;
}

export interface NumberedRemark {
	number: number;
	remark: Remark;
}

/** The pin of a comment that isn't saved yet. */
export interface NewPin {
	number: number;
	place: Place;
}

/** The numbered pins on the page, and where what they're about is now. They stay clear of the parts that cover the page. */
export function createPins(textMarks: TextMarks, covers: () => Covers, open: (id: string) => void) {
	const box = element("div", {
		ariaLabel: "Remarks on this page",
		className: "pins",
		hidden: true,
		role: "group",
	});
	const buttons = new Map<string, HTMLButtonElement>();
	const elements = new Map<string, Element>();
	const fresh = element("span", { ariaHidden: "true", className: "pin current", hidden: true });
	let shown: Array<NumberedRemark> = [];
	let added: NewPin | undefined;

	const hasElement = (id: string) => elements.get(id)?.isConnected === true;

	/** Where a remark's subject is, when the page still has it. */
	function placeOf(remark: Remark): Place | undefined {
		switch (remark.kind) {
			case "area":
				return { area: remark.area, kind: "area" };
			case "text": {
				const range = textMarks.rangeOf(remark.id);
				return range && { kind: "text", range };
			}
			case "element": {
				const known = elements.get(remark.id);
				const isShown = known?.isConnected && !isEmpty(known.getBoundingClientRect());
				return isShown ? { element: known, kind: "element" } : undefined;
			}
		}
	}

	/** Puts each pin at the corner of its subject, and beside another pin that's there already. */
	function place() {
		const taken: Array<Spot> = [];
		const { free, parts } = covers();
		const isCovered = (spot: Spot) => parts.some((part) => isUnder(part, spot));
		const isFree = (spot: Spot) => !isCovered(spot) && taken.every((other) => isApart(spot, other));
		const put = (pin: HTMLElement, at: Place | undefined) => {
			const corner = at && cornerOf(at);
			pin.hidden = !corner;
			if (!corner) {
				return;
			}
			// No scroll brings it out from under the panel, or from under the toolbar at the end of a page.
			const spot = freeSpot(isCovered(corner) ? besideParts(corner, free) : corner, isFree);
			taken.push(spot);
			pin.style.left = `${spot.x}px`;
			pin.style.top = `${spot.y}px`;
		};
		for (const { remark } of shown) {
			const pin = buttons.get(remark.id);
			if (pin) {
				put(pin, placeOf(remark));
			}
		}
		put(fresh, added?.place);
	}

	return {
		/** Where the pin is on screen, when it's shown. */
		boxOf(id: string | undefined): DOMRect | undefined {
			const pin = id === undefined ? fresh : buttons.get(id);
			return pin && !pin.hidden ? pin.getBoundingClientRect() : undefined;
		},
		element: box,
		/** Focuses a remark's pin, and says whether it could. */
		focus(id: string): boolean {
			const pin = buttons.get(id);
			if (!pin || pin.hidden) {
				return false;
			}
			pin.focus();
			return true;
		},
		/** Looks for the elements the page doesn't have any more, or never had. */
		find(remarks: ReadonlyArray<Remark>) {
			const lost = remarks.flatMap((remark) =>
				remark.kind === "element" && !hasElement(remark.id) ? [remark] : [],
			);
			for (const [index, found] of findElements(lost).entries()) {
				const id = lost[index]?.id;
				if (id !== undefined && found) {
					elements.set(id, found);
				} else if (id !== undefined) {
					elements.delete(id);
				}
			}
		},
		/** Whether what a remark is about is on the page, also when it's hidden. */
		has: ({ id, kind }: Remark) =>
			kind === "area" || (kind === "text" ? textMarks.rangeOf(id) !== undefined : hasElement(id)),
		/** Ties a remark that was just made to its own element, which may look like others. */
		know(id: string, known: Element) {
			elements.set(id, known);
		},
		/** Lights the pins of the remarks that are pointed at or have the focus. */
		light(ids: ReadonlySet<string>) {
			for (const [id, pin] of buttons) {
				pin.classList.toggle("is-lit", ids.has(id));
			}
		},
		place,
		placeOf,
		update(
			remarks: Array<NumberedRemark>,
			{ current, next }: { current: string | undefined; next: NewPin | undefined },
		) {
			shown = remarks;
			added = next;
			const ids = new Set(remarks.map(({ remark }) => remark.id));
			for (const [id, pin] of buttons) {
				if (!ids.has(id)) {
					pin.remove();
					buttons.delete(id);
				}
			}
			for (const [index, { number, remark }] of remarks.entries()) {
				let pin = buttons.get(remark.id);
				if (!pin) {
					pin = button({ className: "pin" }, () => open(remark.id));
					pin.dataset["id"] = remark.id;
					buttons.set(remark.id, pin);
					// In number order, so that Tab goes through them that way.
					box.insertBefore(pin, box.children[index] ?? null);
				}
				pin.textContent = String(number);
				pin.ariaLabel = `Remark ${number}: ${remark.comment}`;
				pin.classList.toggle("current", remark.id === current);
			}
			fresh.textContent = next ? String(next.number) : "";
			box.append(fresh);
			box.hidden = remarks.length === 0 && !next;
			place();
		},
	};
}

/** Finds what a comment is about on the page as it is now. */
export function findPlace(subject: Subject): Place | undefined {
	switch (subject.kind) {
		case "area":
			return { area: subject.area, kind: "area" };
		case "text": {
			const range = findQuote(readPage(), subject);
			return range && { kind: "text", range };
		}
		case "element": {
			const found = findElement(subject);
			return found && { element: found, kind: "element" };
		}
	}
}

/** The spot for a pin whose point is at the top left of a place, or nothing when the place is out of sight. */
function cornerOf(place: Place) {
	const uncut = uncutBoxOf(place);
	if (isEmpty(uncut) || isEmpty(overlapOf(uncut, windowBox()))) {
		return undefined;
	}
	const [first] = place.kind === "text" ? place.range.getClientRects() : [];
	const left = Math.max(uncut.left, first?.left ?? uncut.left);
	return {
		x: SPACE + clamp(left - PIN + REACH - SPACE, innerWidth - PIN - 2 * SPACE),
		y: SPACE + clamp(uncut.top - PIN + REACH - SPACE, innerHeight - PIN - 2 * SPACE),
	};
}

/** The nearest spot to a covered one in the free part of the window. */
const besideParts = ({ x, y }: Spot, { bottom, left, right, top }: DOMRect): Spot => ({
	x: Math.max(left + SPACE, Math.min(x, right - STEP)),
	y: Math.max(top + SPACE, Math.min(y, bottom - STEP)),
});

/**
 * The first free spot: along the row to the right, then to the left, then on the rows below and above. Only a
 * window that's full of pins has none, and then this one goes over another.
 */
function freeSpot(from: Spot, isFree: (spot: Spot) => boolean): Spot {
	const columns = stepsFrom(from.x, innerWidth);
	for (const y of stepsFrom(from.y, innerHeight)) {
		for (const x of columns) {
			if (isFree({ x, y })) {
				return { x, y };
			}
		}
	}
	return from;
}

const isApart = (one: Spot, other: Spot) =>
	Math.abs(one.x - other.x) >= STEP || Math.abs(one.y - other.y) >= STEP;

/** Whether a pin would be under a part of the interface, or too close to it. */
const isUnder = ({ bottom, left, right, top }: DOMRect, { x, y }: Spot) =>
	x < right + SPACE && x + STEP > left && y < bottom + SPACE && y + STEP > top;

/** A pin's positions along one side of the window that keep it inside: the first one, those after, those before. */
function stepsFrom(first: number, limit: number): Array<number> {
	const steps = [first];
	for (let at = first + STEP; at + STEP <= limit; at += STEP) {
		steps.push(at);
	}
	for (let at = first - STEP; at >= SPACE; at -= STEP) {
		steps.push(at);
	}
	return steps;
}
