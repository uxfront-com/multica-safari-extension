import { createCallNative } from "../../src/background/native.js";
import { createReviews } from "../../src/background/reviews.js";
import { createStore } from "../../src/background/store.js";
import type { StorageArea } from "../../src/background/store.js";
import { createTargets } from "../../src/background/targets.js";
import { FakeMultica } from "./fake-multica.js";
import { memoryStorage } from "./memory-storage.js";

export const PAGE = "https://shop.example/cart";
export const TARGET = { agentId: "agent-1", projectId: "project-1", workspaceId: "workspace-1" };
export const QUOTE = { after: " today", before: "Buy ", comment: "Wrong price", quote: "2 for 1" };

export const DRAWN = {
	area: { height: 80, width: 120, x: 40, y: 900 },
	comment: "Cut off",
	pngBase64: "iVBORw0",
};

/** The background's logic over a fake Multica. */
export function background(storage: StorageArea = memoryStorage(), multica = new FakeMultica()) {
	const store = createStore(storage);
	const callNative = createCallNative(multica.sendNativeMessage);
	return {
		multica,
		reviews: createReviews({ callNative, newId: () => crypto.randomUUID(), store }),
		/** The same storage after Safari stopped the script and started it again. */
		restart: () => background(storage, multica),
		store,
		targets: createTargets(store, callNative),
	};
}
