import type { Environment } from "../shared/messages.js";

/** The browser and window the page is seen in now. */
export function readEnvironment(): Environment {
	return {
		browser: browserName(navigator.userAgent),
		colorScheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
		// A zoomed page has a long fraction, like 1.100000023841858.
		pixelRatio: Math.round(devicePixelRatio * 100) / 100,
		viewportHeight: innerHeight,
		viewportWidth: innerWidth,
	};
}

/** "Safari 27.0", or everything the browser says of itself when that isn't in it. */
export function browserName(userAgent: string): string {
	const version = /Version\/([\d.]+)(?: \S+)? Safari\//.exec(userAgent)?.[1];
	return version === undefined ? userAgent : `Safari ${version}`;
}
