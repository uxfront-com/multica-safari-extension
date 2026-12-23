import type Browser from "webextension-polyfill";

declare global {
	/** Safari's own extension API. Only the types come from the polyfill's package. */
	const browser: typeof Browser;
}
