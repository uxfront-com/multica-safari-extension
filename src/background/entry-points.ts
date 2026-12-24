import type { Menus, Tabs } from "webextension-polyfill";

import type { CommentOnThis } from "../shared/messages.js";

interface Dependencies {
	/** Puts an item in the menu of a right-click, in place of the one an earlier start left. */
	createItem: (item: Menus.CreateCreatePropertiesType) => Promise<void>;
	/** Turns review mode on, and says whether the page can be reviewed. */
	turnOn: (tab: Tabs.Tab) => Promise<boolean>;
	sendToTab: (tabId: number, message: CommentOnThis) => Promise<void>;
}

/** The item in the menu of a right-click on a page. */
export function createEntryPoints({ createItem, sendToTab, turnOn }: Dependencies) {
	return {
		addItem(): Promise<void> {
			return createItem({
				// Safari's "all" also puts it on tabs and on the extension's own button.
				contexts: ["page", "frame", "selection", "link", "editable", "image", "video", "audio"],
				documentUrlPatterns: ["http://*/*", "https://*/*"],
				id: "comment-on-this",
				title: "Comment on this",
			});
		},

		/** Turns review mode on if it's off, then asks the page for a comment. */
		async itemClicked(
			{ selectionText }: Pick<Menus.OnClickData, "selectionText">,
			tab: Tabs.Tab | undefined,
		): Promise<void> {
			if (tab?.id !== undefined && (await turnOn(tab))) {
				await sendToTab(tab.id, { selectionText, type: "commentOnThis" });
			}
		},
	};
}
