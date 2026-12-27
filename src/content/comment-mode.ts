import type { Area } from "../shared/messages.js";
import { element } from "./dom.js";
import { describeElement, nameOf } from "./element.js";
import { isEmpty } from "./place.js";
import { isText } from "./quote.js";

/** A shorter drag is a click that slipped. */
const SMALLEST = 8;
/** How far one press of an arrow key moves or sizes the box. */
const STEP = 10;
const FIRST_BOX = { height: 200, width: 320 };

interface Point {
	x: number;
	y: number;
}

/** A press of the pointer that hasn't ended. */
interface Press {
	from: Point;
	/** Where it began in the page's text. Without it, a drag marks an area. */
	caret: Range | undefined;
	/** The text dragged over so far. */
	range?: Range;
	isDrag: boolean;
}

interface Actions {
	announce: (text: string) => void;
	/** Marks the text a drag has gone over, or none. */
	showText: (range: Range | undefined) => void;
	/** Whether a comment is open that has to be saved or cancelled before the next one. */
	isBusy: () => boolean;
	pin: (target: Element) => void;
	quote: (range: Range) => void;
	/** The area counts from the top left of what's on screen. */
	draw: (area: Area) => void;
}

/** What the pointer rests on when the mode starts, and what the page had focused. */
interface Start {
	pointer: Point | undefined;
	focused: Element | undefined;
}

export type CommentMode = ReturnType<typeof createCommentMode>;

/**
 * Covers the page, so that pointing at it comments on it: a click for an element, and a drag for its text or for
 * an area. The page gets none of it.
 */
export function createCommentMode(host: Element, actions: Actions, start: Start) {
	const { announce, draw, isBusy, pin, quote, showText } = actions;
	const outline = element("div", { className: "outline", hidden: true });
	const box = element("div", { className: "crop drawing-box", hidden: true });
	const help = element(
		"p",
		{ className: "unseen", id: "comment-mode-help" },
		"The arrow keys choose an element: left and right for the ones beside it, down for what it holds and up for what holds it. Return comments on it. To draw an area, press Shift and an arrow key. Esc leaves.",
	);
	const cover = element(
		"div",
		{ ariaLabel: "Comment mode", className: "cover", role: "application", tabIndex: -1 },
		help,
	);
	cover.setAttribute("aria-describedby", help.id);
	let target: Element | undefined;
	let pointer = start.pointer;
	let press: Press | undefined;
	let area: Area | undefined;
	/** Whether the pointer or the focus went elsewhere, so nothing is outlined until one is back. */
	let isAway = false;

	/** Finds what a point is on, under the cover. */
	const elementAt = (point: Point) => pageElementAt(host, point);

	function caretAt({ x, y }: Point): Range | undefined {
		cover.style.pointerEvents = "none";
		// Safari has the standard `caretPositionFromPoint` only from 18.4.
		const caret = document.caretRangeFromPoint(x, y) ?? undefined;
		cover.style.pointerEvents = "";
		return caret && caret.startContainer !== host ? caret : undefined;
	}

	function textCaretAt(point: Point): Range | undefined {
		const caret = caretAt(point);
		return caret && isOnText(caret, point) ? caret : undefined;
	}

	function setTarget(next: Element | undefined) {
		target = next;
		const rect = next?.getBoundingClientRect();
		outline.hidden = !rect || isEmpty(rect) || isAway || isBusy() || area !== undefined;
		if (rect) {
			placeBox(outline, rect);
		}
	}

	function setArea(next: Area | undefined) {
		area = next;
		box.hidden = !next;
		if (next) {
			outline.hidden = true;
			placeBox(box, next);
		}
	}

	/** Outlines what the pointer is on, and shows what a drag from there would do. */
	function hover(point: Point, isShift: boolean) {
		isAway = false;
		setTarget(elementAt(point));
		cover.classList.toggle("is-on-text", !isShift && !isBusy() && textCaretAt(point) !== undefined);
	}

	function drag(held: Press, to: Point) {
		if (held.caret) {
			held.range = rangeBetween(held.caret, caretAt(to)) ?? held.range;
			outline.hidden = true;
			showText(held.range);
		} else {
			setArea(areaBetween(held.from, to));
		}
	}

	function stopPress() {
		press = undefined;
		setArea(undefined);
		showText(undefined);
	}

	function finish({ caret, from, isDrag, range }: Press, to: Point) {
		stopPress();
		if (!isDrag) {
			const clicked = elementAt(from);
			if (clicked) {
				pin(clicked);
			}
		} else if (!caret) {
			draw(areaBetween(from, to));
		} else if (range && range.toString().trim() !== "") {
			quote(range);
		}
	}

	cover.addEventListener("focus", () => {
		isAway = false;
		setTarget(target);
	});
	setTarget(start.focused ?? (pointer && elementAt(pointer)));

	return {
		element: cover,
		/** What it draws on the page. The interface shows it over a popover, which the cover is under. */
		marks: [outline, box],
		/** Takes a pointer event over the cover or a popover, or one of a drag that left it. */
		point(event: PointerEvent) {
			const at = { x: event.clientX, y: event.clientY };
			pointer = at;
			switch (event.type) {
				case "pointerdown":
					if (event.button === 0 && !event.ctrlKey) {
						cover.setPointerCapture(event.pointerId);
						setArea(undefined);
						press = {
							caret: event.shiftKey || isBusy() ? undefined : textCaretAt(at),
							from: at,
							isDrag: false,
						};
					}
					break;
				case "pointermove":
					if (!press) {
						if (!area) {
							hover(at, event.shiftKey);
						}
						break;
					}
					press.isDrag ||=
						Math.max(Math.abs(at.x - press.from.x), Math.abs(at.y - press.from.y)) >= SMALLEST;
					if (press.isDrag && !isBusy()) {
						drag(press, at);
					}
					break;
				case "pointerup":
					if (press && event.button === 0) {
						finish(press, at);
					}
					break;
				case "pointercancel":
					stopPress();
					break;
			}
		},
		isPressed: () => press !== undefined,
		/** The text a drag has gone over so far. */
		draggedText: () => press?.range,
		/** The pointer or the focus went to a part of the interface that isn't the cover. */
		leave() {
			isAway = true;
			outline.hidden = true;
			pointer = undefined;
		},
		/** Shows what a drag would do once Shift goes down or up. */
		shift(isShift: boolean) {
			if (pointer && !press && !area) {
				hover(pointer, isShift);
			}
		},
		/** Puts the outline where its element is now, or on what a scroll brought under the pointer. */
		follow() {
			if (press || area) {
				return;
			}
			setTarget(pointer ? elementAt(pointer) : target?.isConnected ? target : undefined);
		},
		/** Scrolls the part of the page under the pointer, and says whether it did. The window scrolls by itself. */
		wheel({ clientX, clientY, ctrlKey, deltaX, deltaY }: WheelEvent): boolean {
			if (ctrlKey) {
				return false;
			}
			const pane = paneFor(elementAt({ x: clientX, y: clientY }), deltaX, deltaY);
			pane?.scrollBy({ behavior: "instant", left: deltaX, top: deltaY });
			return pane !== undefined;
		},
		/** Handles a key, and says whether it was one of the mode's. */
		key({ key, shiftKey }: KeyboardEvent): boolean {
			if (key === "Enter") {
				if (area && !press) {
					const drawn = area;
					setArea(undefined);
					draw(drawn);
				} else if (target && !press) {
					pin(target);
				}
				return true;
			}
			const [right, down] = ARROWS.get(key) ?? [0, 0];
			if (right === 0 && down === 0) {
				return false;
			}
			if (area || shiftKey) {
				const next = area ? moved(area, right * STEP, down * STEP, shiftKey) : firstBox();
				setArea(next);
				announce(
					`${next.width} by ${next.height} pixels, ${next.x} from the left, ${next.y} from the top`,
				);
				return true;
			}
			const middle = { x: innerWidth / 2, y: innerHeight / 2 };
			const next = target?.isConnected ? neighborOf(target, key) : elementAt(middle);
			if (next) {
				isAway = false;
				pointer = undefined;
				next.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
				setTarget(next);
				announce(nameOf(describeElement(next)));
			}
			return true;
		},
	};
}

/** The page's own element at a point on screen. A drawing counts as one, whatever its shapes are. */
export function pageElementAt(host: Element, { x, y }: Point): Element | undefined {
	const found = document.elementsFromPoint(x, y).find((each) => each !== host);
	return found?.closest("svg") ?? found;
}

const ARROWS = new Map<string, readonly [number, number]>([
	["ArrowDown", [0, 1]],
	["ArrowLeft", [-1, 0]],
	["ArrowRight", [1, 0]],
	["ArrowUp", [0, -1]],
]);

/** The element an arrow key goes to: a sibling, the first one inside, or the one around it. */
function neighborOf(from: Element, key: string): Element | undefined {
	if (key === "ArrowUp") {
		const { parentElement } = from;
		return parentElement && parentElement !== document.documentElement ? parentElement : undefined;
	}
	const inside = key === "ArrowDown" ? [...from.children].find(isSeen) : undefined;
	return inside ?? besideOf(from, key === "ArrowLeft" ? -1 : 1);
}

/** The next element that's seen, from the ones around it once its own siblings end. */
function besideOf(from: Element, step: -1 | 1): Element | undefined {
	for (let at: Element | null = from; at && at !== document.body; at = at.parentElement) {
		let sibling: Element | null = at;
		do {
			sibling = step === 1 ? sibling.nextElementSibling : sibling.previousElementSibling;
			if (sibling && isSeen(sibling)) {
				return sibling;
			}
		} while (sibling);
	}
	return undefined;
}

const isSeen = (each: Element) =>
	!isEmpty(each.getBoundingClientRect()) && getComputedStyle(each).visibility === "visible";

/** Whether a point is on a letter beside a caret, and not only near its line. */
function isOnText({ startContainer, startOffset }: Range, { x, y }: Point): boolean {
	if (!isText(startContainer)) {
		return false;
	}
	const letters = document.createRange();
	letters.setStart(startContainer, Math.max(0, startOffset - 1));
	letters.setEnd(startContainer, Math.min(startContainer.length, startOffset + 1));
	return [...letters.getClientRects()].some(
		({ bottom, left, right, top }) => x >= left && x <= right && y >= top && y <= bottom,
	);
}

/** The text between two carets, in either order. */
function rangeBetween(from: Range, to: Range | undefined): Range | undefined {
	if (!to) {
		return undefined;
	}
	const isForward = from.compareBoundaryPoints(Range.START_TO_START, to) <= 0;
	const [first, last] = isForward ? [from, to] : [to, from];
	const range = document.createRange();
	range.setStart(first.startContainer, first.startOffset);
	range.setEnd(last.startContainer, last.startOffset);
	return range;
}

/** The innermost part of the page around an element that scrolls by itself, and still can this way. */
function paneFor(from: Element | undefined, right: number, down: number): Element | undefined {
	for (let at = from; at && at !== document.body; at = at.parentElement ?? undefined) {
		if (at === document.documentElement) {
			break;
		}
		const { overflowX, overflowY } = getComputedStyle(at);
		const canMove =
			(/auto|scroll/.test(overflowY) &&
				hasRoom(at.scrollTop, at.scrollHeight - at.clientHeight, down)) ||
			(/auto|scroll/.test(overflowX) &&
				hasRoom(at.scrollLeft, at.scrollWidth - at.clientWidth, right));
		if (canMove) {
			return at;
		}
	}
	return undefined;
}

const hasRoom = (at: number, end: number, move: number) =>
	(move < 0 && at > 0) || (move > 0 && at < end - 1);

/** The area between where a drag began and where it is, kept on screen and large enough to see. */
function areaBetween(from: Point, to: Point): Area {
	const x = clamp(to.x, innerWidth);
	const y = clamp(to.y, innerHeight);
	const width = Math.max(SMALLEST, Math.abs(x - from.x));
	const height = Math.max(SMALLEST, Math.abs(y - from.y));
	return {
		height,
		width,
		x: clamp(Math.min(x, from.x), innerWidth - width),
		y: clamp(Math.min(y, from.y), innerHeight - height),
	};
}

/** Puts a box over an area. */
export function placeBox(box: HTMLElement, { height, width, x, y }: Area): void {
	Object.assign(box.style, {
		height: `${height}px`,
		left: `${x}px`,
		top: `${y}px`,
		width: `${width}px`,
	});
}

function firstBox(): Area {
	const width = Math.min(FIRST_BOX.width, innerWidth);
	const height = Math.min(FIRST_BOX.height, innerHeight);
	return {
		height,
		width,
		x: Math.round((innerWidth - width) / 2),
		y: Math.round((innerHeight - height) / 2),
	};
}

function moved(area: Area, right: number, down: number, sizes: boolean): Area {
	if (sizes) {
		return {
			...area,
			height: Math.max(SMALLEST, clamp(area.height + down, innerHeight - area.y)),
			width: Math.max(SMALLEST, clamp(area.width + right, innerWidth - area.x)),
		};
	}
	return {
		...area,
		x: clamp(area.x + right, innerWidth - area.width),
		y: clamp(area.y + down, innerHeight - area.height),
	};
}

export function clamp(value: number, limit: number): number {
	return Math.max(0, Math.min(value, limit));
}
