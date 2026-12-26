/** A shorter move is a press that slipped. */
const SMALLEST = 4;

interface Actions {
	/** Whether it can be dragged now. */
	canStart?: () => boolean;
	/** Takes where the pointer let the part go, and where the part was then. */
	drop: (pointerX: number, part: DOMRect) => void;
}

export type Drag = ReturnType<typeof createDrag>;

/** Lets a person drag a part of the interface sideways by its handle. It goes to its place once it's let go. */
export function createDrag(
	handle: HTMLElement,
	part: HTMLElement,
	{ canStart = () => true, drop }: Actions,
) {
	let from: number | undefined;
	let isMoved = false;

	function end(event: PointerEvent, isDropped: boolean) {
		if (from === undefined) {
			return;
		}
		from = undefined;
		const box = part.getBoundingClientRect();
		part.style.translate = "";
		if (isMoved && isDropped) {
			drop(event.clientX, box);
		}
		// The click of this press comes first. A key's click comes with no press before it, and has to count.
		setTimeout(() => {
			isMoved = false;
		});
	}

	handle.addEventListener("pointerdown", (event) => {
		isMoved = false;
		if (event.isTrusted && event.button === 0 && canStart()) {
			from = event.clientX;
			handle.setPointerCapture(event.pointerId);
		}
	});
	handle.addEventListener("pointermove", ({ clientX }) => {
		if (from !== undefined) {
			isMoved ||= Math.abs(clientX - from) >= SMALLEST;
			part.style.translate = isMoved ? `${clientX - from}px` : "";
		}
	});
	handle.addEventListener("pointerup", (event) => end(event, true));
	handle.addEventListener("pointercancel", (event) => end(event, false));

	return {
		/** Whether the pointer holds it now. */
		isHeld: () => from !== undefined,
		/** Whether the press that just ended was a drag, since a click follows it. */
		wasDrag: () => isMoved,
	};
}
