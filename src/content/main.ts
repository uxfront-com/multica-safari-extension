import type { PageMessage } from "../shared/messages.js";
import { ask } from "./ask.js";
import { showInterface } from "./interface.js";

declare global {
	/** Set while review mode is on in this page, since Safari can run this script more than once. */
	var multicaReviewIsOn: boolean | undefined;
}

if (!globalThis.multicaReviewIsOn) {
	globalThis.multicaReviewIsOn = true;
	const { commentOnThis, remove } = showInterface(ask);
	const receive = (message: unknown) => {
		if (isMessage(message, "commentOnThis")) {
			commentOnThis();
		} else if (isMessage(message, "turnedOff")) {
			browser.runtime.onMessage.removeListener(receive);
			remove();
			globalThis.multicaReviewIsOn = false;
		}
	};
	browser.runtime.onMessage.addListener(receive);
}

function isMessage(message: unknown, type: PageMessage["type"]): boolean {
	return (
		typeof message === "object" && message !== null && "type" in message && message.type === type
	);
}
