import type { Tabs } from "webextension-polyfill";

import type { TurnedOff } from "../shared/messages.js";
import { pageAddress, siteOf } from "./address.js";
import { isString, readItem } from "./store.js";
import type { StorageArea } from "./store.js";

interface Dependencies {
	/** Holds the site each tab in review mode is on. Emptied when Safari quits, as the tabs' ids are. */
	session: StorageArea;
	inject: (tabId: number) => Promise<void>;
	sendToTab: (tabId: number, message: TurnedOff) => Promise<void>;
}

const key = (tabId: number) => `tab:${tabId}`;

/** Which tabs are in review mode. A tab stays in it while it's on the site it was turned on for. */
export function createReviewMode({ inject, sendToTab, session }: Dependencies) {
	const siteOfTab = (tabId: number) => readItem(session, key(tabId), isString);

	const forget = (tabId: number) => session.remove([key(tabId)]);

	async function turnOff(tabId: number): Promise<void> {
		await forget(tabId);
		try {
			await sendToTab(tabId, { type: "turnedOff" });
		} catch {
			// No script answers in a page that's still loading, and it has no toolbar to remove.
		}
	}

	return {
		forget,

		/** Brings the toolbar back after a reload, or a move to another page of the site. */
		async pageLoaded({ id, url }: Tabs.Tab): Promise<void> {
			if (id === undefined) {
				return;
			}
			const site = await siteOfTab(id);
			if (site === undefined) {
				return;
			}
			const address = pageAddress(url);
			if (address !== undefined && siteOf(address) === site) {
				await inject(id);
			} else {
				await forget(id);
			}
		},

		/** Safari's button turns review mode on, and off again. A page that isn't on the web can't be reviewed. */
		async toggle({ id, url }: Tabs.Tab): Promise<void> {
			const address = pageAddress(url);
			if (id === undefined || address === undefined) {
				return;
			}
			if ((await siteOfTab(id)) === siteOf(address)) {
				await turnOff(id);
				return;
			}
			await inject(id);
			await session.set({ [key(id)]: siteOf(address) });
		},

		turnOff,
	};
}
