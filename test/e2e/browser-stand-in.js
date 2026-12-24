// Stands in for Safari's `browser` API, in the page that runs the background script and in the page under
// review. `extension.ts` loads it as text, and carries what crosses between the two.

function createEvent() {
	const listeners = new Set();
	return {
		addListener: (listener) => listeners.add(listener),
		emit: (...values) => [...listeners].map((listener) => listener(...values)),
		removeListener: (listener) => listeners.delete(listener),
	};
}

function createArea() {
	const items = new Map();
	return {
		get: async (key) => (items.has(key) ? { [key]: structuredClone(items.get(key)) } : {}),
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

globalThis.installContentBrowser = () => {
	const onMessage = createEvent();
	globalThis.standIn = { onMessage };
	globalThis.browser = {
		runtime: { onMessage, sendMessage: (message) => globalThis.toBackground(message) },
	};
};

globalThis.installBackgroundBrowser = () => {
	const onClicked = createEvent();
	const onMessage = createEvent();
	const onRemoved = createEvent();
	const onUpdated = createEvent();
	globalThis.standIn = { onClicked, onMessage, onRemoved, onUpdated };
	globalThis.browser = {
		action: { onClicked },
		runtime: {
			id: "extension",
			onMessage,
			sendNativeMessage: (_application, message) => globalThis.toNative(message),
		},
		scripting: { executeScript: () => globalThis.injectContent() },
		storage: { local: createArea(), session: createArea() },
		tabs: {
			captureVisibleTab: (windowId) => globalThis.captureWindow(windowId),
			get: (tabId) => globalThis.getTab(tabId),
			onRemoved,
			onUpdated,
			sendMessage: (_tabId, message) => globalThis.toContent(message),
		},
	};
};
