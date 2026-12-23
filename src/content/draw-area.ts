import type { Area } from "../shared/messages.js";
import { element } from "./dom.js";

/** A smaller drag is a click that slipped. */
const SMALLEST = 8;
/** How far one press of an arrow key moves or sizes the box. */
const STEP = 10;
const FIRST_BOX = { height: 200, width: 320 };

interface Point {
	x: number;
	y: number;
}

interface Actions {
	draw: (area: Area) => void;
	announce: (text: string) => void;
}

/** Covers the page while an area is drawn, with the pointer or with the keyboard. */
export function createAreaDrawing({ announce, draw }: Actions) {
	const box = element("div", { className: "crop drawing-box", hidden: true });
	const hint = element(
		"p",
		{ className: "hint", id: "drawing-hint" },
		"Drag over an area. With the keyboard, move the box with the arrow keys, size it with Shift and the arrow keys, and press Enter. Esc cancels.",
	);
	const cover = element(
		"div",
		{ ariaLabel: "Draw an area", className: "cover", role: "application", tabIndex: -1 },
		box,
		hint,
	);
	cover.setAttribute("aria-describedby", hint.id);
	let area: Area | undefined;
	let origin: Point | undefined;

	function setArea(next: Area | undefined) {
		area = next;
		box.hidden = !next;
		if (next) {
			placeBox(box, next);
		}
	}

	cover.addEventListener("pointerdown", (event) => {
		if (event.button === 0 && event.isTrusted) {
			cover.setPointerCapture(event.pointerId);
			origin = { x: event.clientX, y: event.clientY };
			setArea(undefined);
		}
	});
	cover.addEventListener("pointermove", (event) => {
		if (origin) {
			setArea(areaBetween(origin, event));
		}
	});
	cover.addEventListener("pointerup", (event) => {
		if (!origin) {
			return;
		}
		const drawn = areaBetween(origin, event);
		origin = undefined;
		if (drawn.width >= SMALLEST && drawn.height >= SMALLEST) {
			draw(drawn);
		} else {
			setArea(undefined);
		}
	});
	cover.addEventListener("pointercancel", () => {
		origin = undefined;
		setArea(undefined);
	});

	return {
		element: cover,
		/** Handles a key, and says whether it was one of the drawing's. */
		key({ key, shiftKey }: KeyboardEvent): boolean {
			if (key === "Enter") {
				if (area && !origin) {
					draw(area);
				}
				return true;
			}
			const [right, down] = ARROWS.get(key) ?? [0, 0];
			if (right === 0 && down === 0) {
				return false;
			}
			const next = area ? moved(area, right * STEP, down * STEP, shiftKey) : firstBox();
			setArea(next);
			announce(
				`${next.width} by ${next.height} pixels, ${next.x} from the left, ${next.y} from the top`,
			);
			return true;
		},
	};
}

const ARROWS = new Map<string, readonly [number, number]>([
	["ArrowDown", [0, 1]],
	["ArrowLeft", [-1, 0]],
	["ArrowRight", [1, 0]],
	["ArrowUp", [0, -1]],
]);

/** The area between where a drag began and where it is, kept on screen. */
function areaBetween(from: Point, { clientX, clientY }: PointerEvent): Area {
	const x = clamp(clientX, innerWidth);
	const y = clamp(clientY, innerHeight);
	return {
		height: Math.abs(y - from.y),
		width: Math.abs(x - from.x),
		x: Math.min(x, from.x),
		y: Math.min(y, from.y),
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
