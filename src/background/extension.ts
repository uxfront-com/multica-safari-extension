import type Browser from "webextension-polyfill";
import type { Runtime, Tabs } from "webextension-polyfill";

import type { Area, Reply, Request, Requests, RequestType } from "../shared/messages.js";
import { pageAddress } from "./address.js";
import { cropImage } from "./capture.js";
import { describeFailure, Failure } from "./failure.js";
import { createCallNative } from "./native.js";
import { createReviewMode } from "./review-mode.js";
import { createReviews } from "./reviews.js";
import { createStore } from "./store.js";
import { createTargets } from "./targets.js";

interface Page {
	address: string;
	tab: Tabs.Tab;
	tabId: number;
}

type Handlers = {
	[K in RequestType]: (page: Page, input: Requests[K]["input"]) => Promise<Requests[K]["output"]>;
};

/** Wires the background script to Safari. */
export function startBackground(browser: typeof Browser): void {
	const store = createStore(browser.storage.local);
	const callNative = createCallNative((application, message) =>
		browser.runtime.sendNativeMessage(application, message),
	);
	const reviews = createReviews({ callNative, newId: () => crypto.randomUUID(), store });
	const targets = createTargets(store, callNative);
	const reviewMode = createReviewMode({
		inject: async (tabId) => {
			await browser.scripting.executeScript({ files: ["content.js"], target: { tabId } });
		},
		sendToTab: async (tabId, message) => {
			await browser.tabs.sendMessage(tabId, message);
		},
		session: browser.storage.session,
	});

	async function capture({ tab, tabId }: Page, area: Area, viewportWidth: number) {
		const image = await browser.tabs.captureVisibleTab(tab.windowId, { format: "png" });
		// Safari captures the window's front tab, which may have changed since the page asked.
		const { active } = await browser.tabs.get(tabId);
		if (!active) {
			throw new Failure(
				"tab_changed",
				"Another tab came to the front. Go back to the page and draw the area again.",
			);
		}
		return cropImage(image, area, viewportWidth);
	}

	const handlers: Handlers = {
		addArea: ({ address }, input) => reviews.addArea(address, input),
		addText: ({ address }, input) => reviews.addText(address, input),
		capture: (page, { area, viewportWidth }) => capture(page, area, viewportWidth),
		deleteRemark: ({ address }, input) => reviews.deleteRemark(address, input),
		editRemark: ({ address }, input) => reviews.editRemark(address, input),
		image: (_page, input) => reviews.image(input),
		page: ({ address }) => reviews.page(address),
		retry: ({ address }) => reviews.send(address),
		send: ({ address }, { agentId, projectId, workspaceId }) =>
			reviews.send(address, { agentId, projectId, workspaceId }),
		startOver: ({ address }) => reviews.startOver(address),
		targets: ({ address }, { workspaceId }) => targets.targets(address, workspaceId),
		turnOff: async ({ tabId }) => {
			await reviewMode.turnOff(tabId);
			return null;
		},
		workspaces: ({ address }) => targets.workspaces(address),
	};

	function handle<T extends RequestType>(type: T, page: Page, request: Requests[T]["input"]) {
		return handlers[type](page, request);
	}

	async function reply(message: unknown, sender: Runtime.MessageSender): Promise<Reply<unknown>> {
		try {
			// Only this extension's script in a page may ask. Pages can't reach this listener at all.
			const page = pageOf(sender);
			if (sender.id !== browser.runtime.id || !page || !isRequest(message, handlers)) {
				throw new Failure("not_allowed", "The extension doesn't answer this request.");
			}
			return { ok: true, value: await handle(message.type, page, message) };
		} catch (error) {
			return { ...describeFailure(error), ok: false };
		}
	}

	browser.runtime.onMessage.addListener(reply);
	browser.action.onClicked.addListener((tab) => {
		void reviewMode.toggle(tab);
	});
	browser.tabs.onRemoved.addListener((tabId) => {
		void reviewMode.forget(tabId);
	});
	browser.tabs.onUpdated.addListener((_tabId, change, tab) => {
		if (change.status === "complete") {
			void reviewMode.pageLoaded(tab);
		}
	});
}

function pageOf({ tab, url }: Runtime.MessageSender): Page | undefined {
	const address = pageAddress(tab?.url ?? url);
	if (tab?.id === undefined || address === undefined) {
		return undefined;
	}
	return { address, tab, tabId: tab.id };
}

function isRequest(message: unknown, handlers: Handlers): message is Request {
	return (
		typeof message === "object" &&
		message !== null &&
		"type" in message &&
		typeof message.type === "string" &&
		Object.hasOwn(handlers, message.type)
	);
}
