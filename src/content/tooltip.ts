import { element } from "./dom.js";

/** What's left free between a tooltip and the window's edge. */
const EDGE = 8;

/** Gives a control the words that show on hover and on focus, with the keys that do the same. */
export function setTip(control: HTMLElement, text: string, keys = ""): void {
	control.dataset["tip"] = text;
	control.dataset["keys"] = keys;
}

/** The words beside the control that's pointed at, or that has the focus. */
export function createTooltip() {
	const words = element("span");
	const keys = element("span", { className: "keys" });
	const bubble = element("div", { className: "bubble" }, words, keys);
	const tip = element("div", { ariaHidden: "true", className: "tip", hidden: true }, bubble);
	/** The control it's for, also while it's closed. */
	let owner: HTMLElement | undefined;

	function place(control: HTMLElement) {
		const { bottom, left, top, width } = control.getBoundingClientRect();
		const { offsetHeight, offsetWidth } = tip;
		const isOver = top >= offsetHeight;
		const middle = left + width / 2 - offsetWidth / 2;
		tip.classList.toggle("is-under", !isOver);
		tip.style.top = `${isOver ? top - offsetHeight : bottom}px`;
		tip.style.left = `${Math.max(EDGE, Math.min(middle, innerWidth - offsetWidth - EDGE))}px`;
	}

	/** Shows it for another control. It stays closed for the one it was closed on. */
	function setOwner(next: HTMLElement | undefined) {
		if (next === owner) {
			return;
		}
		owner = next;
		tip.hidden = !next;
		follow();
	}

	/** Keeps it beside its control, with the words that has now, and closes it when the control goes. */
	function follow() {
		if (!owner || tip.hidden) {
			return;
		}
		if (!owner.checkVisibility()) {
			tip.hidden = true;
			return;
		}
		words.textContent = owner.dataset["tip"] ?? "";
		keys.textContent = owner.dataset["keys"] ?? "";
		keys.hidden = keys.textContent === "";
		place(owner);
	}

	return {
		close() {
			tip.hidden = true;
		},
		element: tip,
		/** Takes where the focus went. Only a focus from the keyboard shows it. */
		focusOn(focused: Element | undefined) {
			setOwner(focused?.matches(":focus-visible") ? tipped(focused) : undefined);
		},
		follow,
		/** Takes what the pointer is on. On the tooltip itself, or on nothing that has one, a focused control keeps it. */
		pointAt(pointed: Element | undefined) {
			const isOnTip = pointed !== undefined && tip.contains(pointed);
			const isKept = isOnTip || (!tipped(pointed) && owner?.matches(":focus-visible"));
			if (!isKept) {
				setOwner(tipped(pointed));
			}
		},
	};
}

const tipped = (part: Element | undefined) => part?.closest<HTMLElement>("[data-tip]") ?? undefined;
