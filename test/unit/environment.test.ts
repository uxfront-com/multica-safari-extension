import { expect, test } from "vitest";

import { browserName } from "../../src/content/environment.js";

const MAC =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";

test("names Safari and its version", () => {
	expect(browserName(`${MAC} Version/27.0 Safari/605.1.15`)).toBe("Safari 27.0");
	expect(browserName(`${MAC} Version/17.2.1 Mobile/15E148 Safari/604.1`)).toBe("Safari 17.2.1");
});

test("keeps all of an agent that isn't Safari's own, like one set in the Develop menu", () => {
	expect(browserName(`${MAC} Chrome/140.0 Safari/537.36`)).toContain("Chrome/140.0");
});
