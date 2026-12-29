import { expect, test } from "vitest";

import { assertFits, coverArea, cropArea } from "../../src/background/capture.js";

const AREA = { height: 50, width: 100, x: 10, y: 20 };

test("scales the area by the display's scale", () => {
	const image = { height: 600, width: 800 };
	expect(cropArea(AREA, 800, image)).toEqual(AREA);
	expect(cropArea(AREA, 400, image)).toEqual({ height: 100, width: 200, x: 20, y: 40 });
});

test("keeps the area within the image", () => {
	const area = { height: 999, width: 999, x: -5, y: 580 };
	expect(cropArea(area, 800, { height: 600, width: 800 })).toEqual({
		height: 20,
		width: 800,
		x: 0,
		y: 580,
	});
});

test.each([
	{ ...AREA, width: 0 },
	{ ...AREA, x: 900 },
	{ ...AREA, height: Number.NaN },
])("refuses an empty area", (area) => {
	expect(() => cropArea(area, 800, { height: 600, width: 800 })).toThrow("The area is empty");
});

test("refuses an area when the page has no width", () => {
	expect(() => cropArea(AREA, 0, { height: 600, width: 800 })).toThrow("The area is empty");
});

test.each([
	["wide", { height: 100, width: 400 }, { height: 100, width: 200, x: 0, y: 0 }],
	["tall", { height: 400, width: 100 }, { height: 50, width: 100, x: 0, y: 175 }],
	["small", { height: 10, width: 10 }, { height: 5, width: 10, x: 0, y: 2.5 }],
])("fills a thumbnail with the left of a %s image", (_, image, area) => {
	expect(coverArea(image, { height: 50, width: 100 })).toEqual(area);
});

test("refuses a screenshot that's too large to cross between the extension's scripts", () => {
	const WEBKIT_LIMIT = 64 * 1024 * 1024;
	const largest = 47 * 1024 * 1024;
	expect(() => assertFits(largest)).not.toThrow();
	expect(() => assertFits(largest + 1)).toThrow("too large");
	expect((largest / 3) * 4).toBeLessThan(WEBKIT_LIMIT);
});
