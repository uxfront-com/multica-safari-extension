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

function createArea(first = {}) {
	const items = new Map(Object.entries(first));
	return {
		get: async (wanted) => {
			const keys = wanted === null ? [...items.keys()] : [wanted].flat();
			return Object.fromEntries(
				keys.filter((key) => items.has(key)).map((key) => [key, structuredClone(items.get(key))]),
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

globalThis.installContentBrowser = () => {
	const onMessage = createEvent();
	globalThis.standIn = { onMessage };
	globalThis.browser = {
		runtime: { onMessage, sendMessage: (message) => globalThis.toBackground(message) },
	};
};

globalThis.installBackgroundBrowser = ({ isFull, stored }) => {
	const local = createArea(stored);
	if (isFull) {
		local.set = () => Promise.reject(new Error("The quota was exceeded"));
	}
	const onClicked = createEvent();
	const onMenuClicked = createEvent();
	const onMessage = createEvent();
	const onRemoved = createEvent();
	const onUpdated = createEvent();
	globalThis.standIn = { onClicked, onMenuClicked, onMessage, onRemoved, onUpdated };
	globalThis.browser = {
		action: { onClicked },
		commands: {
			getAll: async () => [{ name: "_execute_action", shortcut: "MacCtrl+Shift+R" }],
		},
		contextMenus: { create: () => {}, onClicked: onMenuClicked, removeAll: async () => {} },
		runtime: {
			id: "extension",
			onMessage,
			sendNativeMessage: (_application, message) => globalThis.toNative(message),
		},
		scripting: { executeScript: () => globalThis.injectContent() },
		storage: { local, session: createArea() },
		tabs: {
			captureVisibleTab: (windowId, options) => globalThis.captureWindow(windowId, options),
			get: (tabId) => globalThis.getTab(tabId),
			onRemoved,
			onUpdated,
			sendMessage: (_tabId, message) => globalThis.toContent(message),
		},
	};
};
