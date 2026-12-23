import type { TurnedOff } from "../shared/messages.js";
import { showToolbar } from "./toolbar.js";

declare global {
	/** Set while review mode is on in this page, since Safari can run this script more than once. */
	var multicaReviewIsOn: boolean | undefined;
}

if (!globalThis.multicaReviewIsOn) {
	globalThis.multicaReviewIsOn = true;
	const removeToolbar = showToolbar();
	const turnOff = (message: unknown) => {
		if (!isTurnedOff(message)) {
			return;
		}
		browser.runtime.onMessage.removeListener(turnOff);
		removeToolbar();
		globalThis.multicaReviewIsOn = false;
	};
	browser.runtime.onMessage.addListener(turnOff);
}

function isTurnedOff(message: unknown): message is TurnedOff {
	return (
		typeof message === "object" &&
		message !== null &&
		"type" in message &&
		message.type === "turnedOff"
	);
}
