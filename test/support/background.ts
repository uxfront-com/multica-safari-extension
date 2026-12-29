import { createCallNative } from "../../src/background/native.js";
import { createReviews } from "../../src/background/reviews.js";
import { createStore } from "../../src/background/store.js";
import type { StorageArea } from "../../src/background/store.js";
import { createTargets } from "../../src/background/targets.js";
import type { Environment, Requests } from "../../src/shared/messages.js";
import { FakeMultica } from "./fake-multica.js";
import { memoryStorage } from "./memory-storage.js";

export const PAGE = "https://shop.example/cart";
export const OTHER_PAGE = "https://shop.example/checkout";
export const TARGET = { agentId: "agent-1", projectId: "project-1", workspaceId: "workspace-1" };
/** What a send carries: the target, and its agent's name. */
export const DESTINATION = { ...TARGET, agentName: "Triager" };

export const ENVIRONMENT: Environment = {
	browser: "Safari 27.0",
	colorScheme: "light",
	pixelRatio: 2,
	viewportHeight: 800,
	viewportWidth: 1280,
};

type NewRemark = Requests["addRemark"]["input"];

export const TEXT: NewRemark = {
	comment: "Wrong price",
	environment: ENVIRONMENT,
	subject: { after: " today", before: "Buy ", kind: "text", quote: "2 for 1" },
	title: "Your cart",
};
export const DRAWN: NewRemark = {
	comment: "Cut off",
	environment: ENVIRONMENT,
	pngBase64: "iVBORw0",
	subject: { area: { height: 80, width: 120, x: 40, y: 900 }, kind: "area" },
	title: "Your cart",
};

/** Stands in for the browser's canvas, which Node doesn't have. */
const fakeThumbnail = async (pngBase64: string) => `small ${pngBase64}`;

/** The background's logic over a fake Multica. */
export function background(
	storage: StorageArea = memoryStorage(),
	multica = new FakeMultica(),
	makeThumbnail = fakeThumbnail,
) {
	/** The time, which a test moves on by itself. */
	const clock = { now: 1_800_000_000_000 };
	const store = createStore(storage);
	const callNative = createCallNative(multica.sendNativeMessage);
	return {
		clock,
		multica,
		reviews: createReviews({
			callNative,
			makeThumbnail,
			newId: () => crypto.randomUUID(),
			now: () => clock.now,
			store,
		}),
		/** The same storage after Safari stopped the script and started it again. */
		restart: () => background(storage, multica, makeThumbnail),
		store,
		targets: createTargets(store, callNative),
	};
}
