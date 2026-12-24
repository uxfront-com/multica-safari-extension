import type { StorageArea } from "../../src/background/store.js";

/** Stands in for a `browser.storage` area. It copies what it's given, as Safari does. */
export function memoryStorage(): StorageArea {
	const items = new Map<string, unknown>();
	return {
		get: async (key) =>
			typeof key === "string" && items.has(key) ? { [key]: structuredClone(items.get(key)) } : {},
		remove: async (keys) => {
			for (const key of [keys].flat()) {
				items.delete(key);
			}
		},
		set: async (added) => {
			for (const [key, item] of Object.entries(added)) {
				items.set(key, structuredClone(item));
			}
		},
	};
}
