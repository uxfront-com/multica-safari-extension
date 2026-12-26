import type { Remark, Subject } from "../shared/messages.js";
import { clamp } from "./comment-mode.js";
import { button, element } from "./dom.js";
import { findElement } from "./element.js";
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

export interface NumberedRemark {
	number: number;
	remark: Remark;
}

/** The pin of a comment that isn't saved yet. */
export interface NewPin {
	number: number;
	place: Place;
}

/** The numbered pins on the page, and where what they're about is now. */
export function createPins(textMarks: TextMarks, open: (id: string) => void) {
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
		const taken: Array<{ x: number; y: number }> = [];
		const put = (pin: HTMLElement, at: Place | undefined) => {
			const corner = at && cornerOf(at);
			pin.hidden = !corner;
			if (!corner) {
				return;
			}
			const free = freeSpot(corner, taken);
			taken.push(free);
			pin.style.left = `${free.x}px`;
			pin.style.top = `${free.y}px`;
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
		/** Looks for the elements again, after the page changed what it holds. */
		find() {
			for (const { remark } of shown) {
				if (remark.kind !== "element" || elements.get(remark.id)?.isConnected) {
					continue;
				}
				const found = findElement(remark);
				if (found) {
					elements.set(remark.id, found);
				} else {
					elements.delete(remark.id);
				}
			}
		},
		/** Ties a remark that was just made to its own element, which may look like others. */
		know(id: string, known: Element) {
			elements.set(id, known);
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
			this.find();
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

/** The nearest spot to the right that no other pin takes, then the same on the row below. */
function freeSpot(from: { x: number; y: number }, taken: ReadonlyArray<{ x: number; y: number }>) {
	const step = PIN + SPACE;
	const spot = { ...from };
	while (taken.some(({ x, y }) => Math.abs(x - spot.x) < step && Math.abs(y - spot.y) < step)) {
		spot.x += step;
		if (spot.x + step > innerWidth) {
			spot.x = from.x;
			spot.y += step;
		}
	}
	return spot;
}
