import type { SiteView } from "../shared/messages.js";
import type { Destination } from "./choices.js";
import { button, element, refill } from "./dom.js";
import { createDrag } from "./drag.js";
import { icon } from "./icons.js";
import type { IconName } from "./icons.js";
import { labelChip } from "./labels.js";
import { setTip } from "./tooltip.js";

export type ToolbarPlace = "left" | "center" | "right";

/** From left to right. */
const PLACES = ["left", "center", "right"] as const;
/** How Safari's names for keys are written on a Mac. */
const KEYS = new Map([
	["Alt", "⌥"],
	["Command", "⌘"],
	["MacCtrl", "⌃"],
	["Shift", "⇧"],
]);

interface Actions {
	/** Starts comment mode, or leaves it. */
	comment: () => void;
	toggleRemarks: () => void;
	send: () => void;
	toggleChoices: () => void;
	showChoices: () => void;
	turnOff: () => void;
	/** Moves the toolbar along the bottom of the window. */
	move: (place: ToolbarPlace) => void;
	/** The part of the window it moves in. */
	freeBox: () => DOMRect;
}

/** What the toolbar shows of the interface. */
interface Shown {
	view: SiteView;
	destination: Destination | undefined;
	isPanelOpen: boolean;
	isChoosing: boolean;
}

export function createToolbar(actions: Actions) {
	const { comment, freeBox, move, send, showChoices, toggleChoices, toggleRemarks, turnOff } =
		actions;
	let place: ToolbarPlace = "center";
	const grip = button(
		{ ariaLabel: "Move the toolbar", className: "grip" },
		() => {
			if (!drag.wasDrag()) {
				move(PLACES[(PLACES.indexOf(place) + 1) % PLACES.length] ?? "center");
			}
		},
		icon("grip"),
	);
	setTip(grip, "Drag to move the toolbar, or press");
	const start = button({ ariaLabel: "Comment", ariaPressed: "false" }, comment, icon("comment"));
	const count = element("span", { className: "count" });
	const remarks = button({}, toggleRemarks, icon("remarks"), count);
	const sendText = element("span", { className: "send-text" });
	const sendButton = button({ className: "send" }, send);
	const labels = button({ className: "labels", hidden: true }, showChoices);
	setTip(labels, "Change the labels");
	const change = button({ ariaLabel: "Change" }, toggleChoices, icon("change"));
	change.ariaDescription = CHANGE;
	setTip(change, CHANGE);
	const close = button({ ariaLabel: "Turn off review mode" }, turnOff, icon("turnOff"));
	setTip(close, "Turn off review mode");
	const buttons = [grip, start, remarks, sendButton, labels, change, close];
	const toolbar = element(
		"div",
		{ ariaLabel: "Multica Review", className: "toolbar", role: "toolbar" },
		...buttons,
	);
	const drag = createDrag(grip, toolbar, {
		drop: (_pointerX, { left, width }) => {
			const free = freeBox();
			const travelled = (left - free.left) / Math.max(1, free.width - width);
			move(travelled < 1 / 4 ? "left" : travelled > 3 / 4 ? "right" : "center");
		},
	});

	/** The toolbar is one stop for the Tab key, and the arrow keys move inside it. */
	function setStop(stop: HTMLButtonElement) {
		for (const each of buttons) {
			each.tabIndex = each === stop ? 0 : -1;
		}
	}
	setStop(start);

	return {
		commentButton: start,
		changeButton: change,
		element: toolbar,
		isDragged: drag.isHeld,
		/** Moves the focus for an arrow key, and says whether it did. */
		key(key: string): boolean {
			const shown = buttons.filter((each) => !each.hidden);
			const at = shown.findIndex((each) => each.matches(":focus"));
			const step = { ArrowLeft: -1, ArrowRight: 1 }[key];
			if (at === -1 || step === undefined) {
				return false;
			}
			const next = shown.at((at + step) % shown.length);
			if (next) {
				setStop(next);
				next.focus();
			}
			return true;
		},
		remarksButton: remarks,
		/** Shows whether comment mode is on. */
		setCommenting(isOn: boolean) {
			start.ariaPressed = String(isOn);
		},
		/** Shows the letters that are shortcuts, while they are. */
		setLetterKeys(isOn: boolean) {
			setTip(start, "Comment", isOn ? "C" : "⌥C");
			setTip(remarks, "Remarks", isOn ? "R" : "");
			start.setAttribute("aria-keyshortcuts", isOn ? "C Alt+C" : "Alt+C");
			if (isOn) {
				remarks.setAttribute("aria-keyshortcuts", "R");
			} else {
				remarks.removeAttribute("aria-keyshortcuts");
			}
		},
		setPlace(next: ToolbarPlace) {
			place = next;
		},
		/** Shows Safari's own shortcut for review mode. */
		setShortcut(shortcut: string) {
			const keys = shortcut.split("+").map((key) => KEYS.get(key) ?? key);
			setTip(close, "Turn off review mode", keys.join(""));
		},
		update({ destination, isChoosing, isPanelOpen, view }: Shown) {
			count.textContent = String(view.remarks.length);
			remarks.ariaLabel = `Remarks ${view.remarks.length}`;
			remarks.ariaExpanded = String(isPanelOpen);
			change.ariaExpanded = String(isChoosing);
			const look = sendLook(view, destination);
			sendText.textContent = look.text;
			refill(
				sendButton,
				sendButton.querySelector(`.icon-${look.mark}`) ?? icon(look.mark),
				sendText,
			);
			setTip(sendButton, look.tip);
			sendButton.classList.toggle("primary", look.isReady && !isChoosing);
			// A review that's under way has its labels already.
			const chosen = "lockedIds" in view.send ? [] : (destination?.labels ?? []);
			const names = chosen.map(({ name }) => name).join(", ");
			sendButton.ariaLabel = names === "" ? look.text : `${look.text}, labels: ${names}`;
			labels.ariaLabel = `Labels: ${names}`;
			if (chosen.length === 0 && labels.tabIndex === 0) {
				setStop(sendButton);
			}
			labels.hidden = chosen.length === 0;
			labels.replaceChildren(...chosen.map(labelChip));
		},
	};
}

const CHANGE = "Change where it goes, and its labels";

interface SendLook {
	text: string;
	tip: string;
	mark: IconName;
	/** Whether a click sends. */
	isReady: boolean;
}

/** What the send button says. */
function sendLook({ remarks, send }: SiteView, destination: Destination | undefined): SendLook {
	const isReady = false;
	if (send.phase === "sending") {
		const text = `Sending ${send.lockedIds.length}…`;
		return { isReady, mark: "send", text, tip: "Show how it's going" };
	}
	if (send.phase === "unconfirmed") {
		const tip = "Multica hasn't confirmed your review. Press to retry it or start over.";
		return { isReady, mark: "alert", text: "Not confirmed", tip };
	}
	if (remarks.length === 0) {
		return { isReady, mark: "send", text: "Send", tip: "There's nothing to send yet" };
	}
	if (!destination) {
		const tip = "Choose where it goes, then send";
		return { isReady, mark: "send", text: `Send ${remarks.length}`, tip };
	}
	const text = `Send ${remarks.length} to ${destination.agentName}`;
	return { isReady: true, mark: "send", text, tip: text };
}
