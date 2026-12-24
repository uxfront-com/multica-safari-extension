import type { StorageArea } from "../../src/background/store.js";

/** Stands in for a `browser.storage` area. It copies what it's given, as Safari does. */
export function memoryStorage(
	first: Awaited<ReturnType<StorageArea["get"]>> = {},
): StorageArea & Required<Pick<StorageArea, "getKeys">> {
	const items = new Map(Object.entries(structuredClone(first)));
	return {
		get: async (wanted) => {
			const keys = wanted === null ? [...items.keys()] : [wanted].flat();
			return Object.fromEntries(
				keys
					.filter((key) => typeof key === "string")
					.filter((key) => items.has(key))
					.map((key) => [key, structuredClone(items.get(key))]),
			);
		},
		getKeys: async () => [...items.keys()],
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
