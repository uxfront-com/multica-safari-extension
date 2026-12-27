import { expect, test } from "vitest";

import manifest from "../../src/manifest.json" with { type: "json" };

test("lets no page message the extension or load its files", () => {
	expect(manifest).not.toHaveProperty("externally_connectable");
	expect(manifest).not.toHaveProperty("web_accessible_resources");
});

test("asks for no access to every site", () => {
	expect(manifest).not.toHaveProperty("host_permissions");
	expect(manifest).not.toHaveProperty("content_scripts");
	expect([...manifest.permissions].sort()).toEqual([
		"activeTab",
		"contextMenus",
		"nativeMessaging",
		"scripting",
		"storage",
		"unlimitedStorage",
	]);
});
