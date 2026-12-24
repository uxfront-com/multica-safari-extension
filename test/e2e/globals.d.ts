import type { Reply, Request } from "../../src/shared/messages.js";

interface StandInEvent {
	emit: (...values: ReadonlyArray<unknown>) => Array<unknown>;
}

declare global {
	/** What `browser-stand-in.js` leaves in each page, for the tests to call. */
	const standIn: Record<
		"onClicked" | "onMenuClicked" | "onMessage" | "onRemoved" | "onUpdated",
		StandInEvent
	>;

	/** Sends a request as the content script does. */
	const toBackground: <T>(message: Partial<Request>) => Promise<Reply<T>>;
}
