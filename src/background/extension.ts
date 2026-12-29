import type Browser from "webextension-polyfill";
import type { Runtime, Tabs } from "webextension-polyfill";

import type {
	Area,
	PageMessage,
	Reply,
	Request,
	Requests,
	RequestType,
	Settings,
} from "../shared/messages.js";
import { pageAddress, siteOf } from "./address.js";
import { makeThumbnail } from "./capture.js";
import { createCaptures } from "./captures.js";
import { createEntryPoints } from "./entry-points.js";
import { describeFailure, Failure } from "./failure.js";
import { readLabels } from "./labels.js";
import { movePages } from "./migrate.js";
import { createCallNative } from "./native.js";
import { createReviewMode } from "./review-mode.js";
import { createReviews } from "./reviews.js";
import { createDrafts, createSelections, createStore } from "./store.js";
import { createTargets } from "./targets.js";

/**
 * How Safari hands over a capture. It encodes a large window as a PNG 7 times slower, and the comment waits for it.
 * What's saved and sent is a PNG.
 */
const CAPTURE_FORMAT = { format: "jpeg", quality: 95 } as const;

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
	const drafts = createDrafts(browser.storage.session);
	const selections = createSelections(browser.storage.session);
	/** Why the remarks of an earlier version couldn't be moved, if they couldn't. The next start tries again. */
	const moveProblem = movePages(browser.storage.local, store).then(
		() => undefined,
		(error: unknown) =>
			`Your remarks from before the update couldn't be moved (${describeFailure(error).message}). They're still saved, and the extension tries again the next time it starts.`,
	);
	const callNative = createCallNative((application, message) =>
		browser.runtime.sendNativeMessage(application, message),
	);
	const captures = createCaptures(() => crypto.randomUUID());
	const reviews = createReviews({
		callNative,
		makeThumbnail,
		newId: () => crypto.randomUUID(),
		now: () => Date.now(),
		store,
	});
	const targets = createTargets(store, callNative);
	async function sendToTab(tabId: number, message: PageMessage) {
		await browser.tabs.sendMessage(tabId, message);
	}
	const reviewMode = createReviewMode({
		inject: async (tabId) => {
			await browser.scripting.executeScript({ files: ["content.js"], target: { tabId } });
		},
		sendToTab,
		session: browser.storage.session,
	});
	const entryPoints = createEntryPoints({
		createItem: async (item) => {
			// The item outlives this script, and Safari refuses a second one with its id.
			await browser.contextMenus.removeAll();
			browser.contextMenus.create(item);
		},
		sendToTab,
		turnOn: reviewMode.turnOn,
	});

	async function withShortcut(settings: Omit<Settings, "shortcut">): Promise<Settings> {
		const commands = await browser.commands.getAll();
		const shortcut = commands.find(({ name }) => name === "_execute_action")?.shortcut;
		// It's empty when the person took the shortcut away.
		return shortcut ? { ...settings, shortcut } : settings;
	}

	async function capture({ tab, tabId }: Page, area: Area, viewportWidth: number) {
		captures.drop(tabId);
		const image = await browser.tabs.captureVisibleTab(tab.windowId, CAPTURE_FORMAT);
		// Safari captures the window's front tab, which may have changed since the page asked.
		const { active } = await browser.tabs.get(tabId);
		if (!active) {
			throw new Failure(
				"tab_changed",
				"Another tab came to the front. Go back to the page and draw the area again.",
			);
		}
		return { captureId: captures.hold(tabId, image, area, viewportWidth) };
	}

	const handlers: Handlers = {
		addRemark: ({ address }, input) => reviews.addRemark(address, input),
		capture: (page, { area, viewportWidth }) => capture(page, area, viewportWidth),
		choose: ({ address }, { agentId, agentName, labelIds, projectId, workspaceId }) =>
			reviews.choose(address, { agentId, agentName, labelIds, projectId, workspaceId }),
		deleteRemark: ({ address }, input) => reviews.deleteRemark(address, input),
		draft: ({ address }) => drafts.draft(address),
		editRemark: ({ address }, input) => reviews.editRemark(address, input),
		image: (_page, input) => reviews.image(input),
		keepDraft: ({ address }, { draft }) => drafts.keepDraft(address, draft),
		keepSelection: ({ tabId }, { id }) => selections.keepSelection(tabId, id),
		labels: (_page, { workspaceId }) => readLabels(callNative, workspaceId),
		picture: ({ tabId }, { captureId }) => captures.picture(tabId, captureId),
		preview: ({ tabId }, { captureId, size }) => captures.preview(tabId, captureId, size),
		restoreRemark: ({ address }, input) => reviews.restoreRemark(address, input),
		retry: ({ address }) => reviews.send(address),
		review: async ({ address }) => ({
			...(await reviews.review(address)),
			moveProblem: await moveProblem,
		}),
		saveSettings: async ({ address }, input) =>
			withShortcut(await store.saveSettings(siteOf(address), input)),
		send: ({ address }, { agentId, agentName, labelIds, projectId, workspaceId }) =>
			reviews.send(address, { agentId, agentName, labelIds, projectId, workspaceId }),
		sendTarget: ({ address }) => targets.sendTarget(address),
		settings: async ({ address }) => withShortcut(await store.settings(siteOf(address))),
		startOver: ({ address }) => reviews.startOver(address),
		takeSelection: ({ tabId }) => selections.takeSelection(tabId),
		targets: ({ address }, { workspaceId }) => targets.targets(address, workspaceId),
		thumbnail: ({ address }, input) => reviews.thumbnail(address, input),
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
			// Every answer about remarks needs them in their new place.
			await moveProblem;
			return { ok: true, value: await handle(message.type, page, message) };
		} catch (error) {
			return { ...describeFailure(error), ok: false };
		}
	}

	browser.runtime.onMessage.addListener(reply);
	browser.action.onClicked.addListener((tab) => {
		void reviewMode.toggle(tab);
	});
	browser.contextMenus.onClicked.addListener((info, tab) => {
		void entryPoints.itemClicked(info, tab);
	});
	void entryPoints.addItem();
	browser.tabs.onRemoved.addListener((tabId) => {
		captures.drop(tabId);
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
