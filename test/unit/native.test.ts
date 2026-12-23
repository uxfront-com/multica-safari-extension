import { expect, test } from "vitest";

import { createCallNative } from "../../src/background/native.js";

test("an empty answer from the native part is a failure of unknown delivery", async () => {
	const callNative = createCallNative(async () => undefined);
	expect(await callNative("workspaces", {})).toMatchObject({
		code: "native_part_failed",
		delivery: "unknown",
		ok: false,
	});
});

test.each([new Error("The app was quit"), "The app was quit"])(
	"a native part that breaks off gives its reason",
	async (thrown) => {
		const callNative = createCallNative(() => Promise.reject(thrown));
		expect(await callNative("workspaces", {})).toMatchObject({
			delivery: "unknown",
			message: "The extension's native part didn't answer (The app was quit).",
			ok: false,
		});
	},
);
