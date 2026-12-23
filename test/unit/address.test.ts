import { expect, test } from "vitest";

import { pageAddress, siteOf } from "../../src/background/address.js";

test.each([
	["https://shop.example/cart?id=1#reviews", "https://shop.example/cart?id=1"],
	["https://shop.example/cart", "https://shop.example/cart"],
	["https://app.example/#/settings", "https://app.example/#/settings"],
	["https://app.example/#", "https://app.example/"],
	["https://app.example/#settings/", "https://app.example/"],
	["http://localhost:3000/a#b", "http://localhost:3000/a"],
	["https://user:secret@shop.example/cart", "https://shop.example/cart"],
])("keeps the remarks of %s under %s", (url, address) => {
	expect(pageAddress(url)).toBe(address);
});

test.each([undefined, "", "about:blank", "file:///etc/hosts", "safari-web-extension://x/a.html"])(
	"has no address for %s",
	(url) => {
		expect(pageAddress(url)).toBeUndefined();
	},
);

test("tells two local servers apart", () => {
	expect(siteOf("http://localhost:3000/a")).not.toBe(siteOf("http://localhost:4000/a"));
});
