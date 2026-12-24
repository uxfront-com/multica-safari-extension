import type { TurnedOff } from "../shared/messages.js";
import { ask } from "./ask.js";
import { showInterface } from "./interface.js";

declare global {
	/** Set while review mode is on in this page, since Safari can run this script more than once. */
	var multicaReviewIsOn: boolean | undefined;
}

if (!globalThis.multicaReviewIsOn) {
	globalThis.multicaReviewIsOn = true;
	const removeInterface = showInterface(ask);
	const turnOff = (message: unknown) => {
		if (!isTurnedOff(message)) {
			return;
		}
		browser.runtime.onMessage.removeListener(turnOff);
		removeInterface();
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
