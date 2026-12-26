import type { SiteView } from "../shared/messages.js";
import { button, element } from "./dom.js";

export type Sheet = "remarks" | "send";

interface Actions {
	/** Starts comment mode, or leaves it. */
	comment: () => void;
	toggle: (sheet: Sheet) => void;
	turnOff: () => void;
}

export function createToolbar({ comment, toggle, turnOff }: Actions) {
	const count = element("span", { className: "count" });
	const letter = element("span", { ariaHidden: "true", className: "shortcut" }, "C");
	const start = button({ ariaPressed: "false" }, comment, "Comment", letter);
	const remarks = button({}, () => toggle("remarks"), "Remarks ", count);
	const send = button({}, () => toggle("send"), "Send");
	const close = button(
		{ ariaLabel: "Turn off review mode", className: "close", title: "Turn off review mode" },
		turnOff,
		"×",
	);
	const buttons = [start, remarks, send, close];
	const toolbar = element(
		"div",
		{ ariaLabel: "Multica Review", className: "toolbar", role: "toolbar" },
		...buttons,
	);

	/** The toolbar is one stop for the Tab key, and the arrow keys move inside it. */
	function setStop(stop: HTMLButtonElement) {
		for (const each of buttons) {
			each.tabIndex = each === stop ? 0 : -1;
		}
	}
	setStop(start);

	return {
		commentButton: start,
		element: toolbar,
		/** Moves the focus for an arrow key, and says whether it did. */
		key(key: string): boolean {
			const at = buttons.findIndex((each) => each.matches(":focus"));
			const step = { ArrowLeft: -1, ArrowRight: 1 }[key];
			if (at === -1 || step === undefined) {
				return false;
			}
			const next = buttons.at((at + step) % buttons.length);
			if (next) {
				setStop(next);
				next.focus();
			}
			return true;
		},
		/** Shows whether comment mode is on. */
		setCommenting(isOn: boolean) {
			start.ariaPressed = String(isOn);
		},
		/** Shows the letter that starts comment mode, while letters are shortcuts. */
		setLetterKeys(isOn: boolean) {
			letter.hidden = !isOn;
			start.setAttribute("aria-keyshortcuts", isOn ? "C Alt+C" : "Alt+C");
			if (isOn) {
				remarks.setAttribute("aria-keyshortcuts", "R");
			} else {
				remarks.removeAttribute("aria-keyshortcuts");
			}
		},
		sheetButton: (sheet: Sheet) => (sheet === "remarks" ? remarks : send),
		update({ address, remarks: all }: SiteView, open: Sheet | undefined) {
			count.textContent = String(all.filter((remark) => remark.address === address).length);
			remarks.ariaExpanded = String(open === "remarks");
			send.ariaExpanded = String(open === "send");
		},
	};
}
