import type { Storage } from "webextension-polyfill";

import type { Draft, Label, Remark, Settings, Target } from "../shared/messages.js";

/** The part of a `browser.storage` area the extension uses. Safari has `getKeys` from 18.4. */
export type StorageArea = Pick<Storage.StorageArea, "get" | "remove" | "set"> &
	Partial<Pick<Storage.StorageArea, "getKeys">>;

/** A chat created for a review, and the target it was created for. */
export interface Chat {
	id: string;
	url: string;
	target: Target;
}

/** A review as it was posted, so it can be repeated exactly. */
export interface Snapshot {
	chat: Chat;
	submissionId: string;
	content: string;
	attachmentIds: Array<string>;
	remarkIds: Array<string>;
	/** Whether an earlier version posted it, for one page. */
	isMoved?: true;
}

/** How the site's last send ended. */
export type StoredSend =
	| { phase: "idle" }
	| { phase: "refused"; reason: string; chat?: Chat }
	/** Several only when an earlier version left more than one page of the site unconfirmed. */
	| { phase: "unconfirmed"; reason: string; snapshots: Array<Snapshot> }
	| { phase: "sent"; url: string; lostImages: number };

/** `deletedAt` is when it was deleted, while it can still be put back. */
export type StoredRemark = Remark & { deletedAt?: number };

export interface StoredSite {
	remarks: Array<StoredRemark>;
	titles: Record<string, string>;
	send: StoredSend;
	/** What's chosen for the next review, from the workspace of the site's choice. Absent when nothing was. */
	labels?: Array<Label>;
	/** The pages whose records an earlier version left, and that this record now holds. */
	movedFrom?: Array<string>;
}

/** The site's last target, with the agent's name once it's known. */
export type Choice = Target & { agentName?: string };

type SiteSettings = Pick<Settings, "isFolded" | "side" | "toolbar">;

export type Store = ReturnType<typeof createStore>;
export type Drafts = ReturnType<typeof createDrafts>;

/** Where earlier versions kept the remarks of each page. */
export const PAGE_PREFIX = "page:";

const LETTER_KEYS = "letterKeys";
const FIRST_SETTINGS: SiteSettings = { isFolded: true, side: "right", toolbar: "center" };

const choiceKey = (site: string) => `choice:${site}`;
const draftKey = (address: string) => `draft:${address}`;
const imageKey = (remarkId: string) => `image:${remarkId}`;
const selectionKey = (tabId: number) => `selection:${tabId}`;
const settingsKey = (site: string) => `settings:${site}`;
const siteKey = (site: string) => `site:${site}`;
const thumbnailKey = (remarkId: string) => `thumbnail:${remarkId}`;

/** Each site's remarks, choice and settings, and the remarks' screenshots. */
export function createStore(area: StorageArea) {
	const queues = new Map<string, Promise<unknown>>();

	async function settings(site: string): Promise<Omit<Settings, "shortcut">> {
		return {
			...FIRST_SETTINGS,
			...(await readItem(area, settingsKey(site), isObject)),
			letterKeys: (await readItem(area, LETTER_KEYS, isBoolean)) ?? true,
		};
	}

	/** Runs one change to a site at a time, since each one reads what's stored and then saves it. */
	function exclusive<T>(site: string, change: () => Promise<T>): Promise<T> {
		const previous = queues.get(site) ?? Promise.resolve();
		const next = previous.then(change, change);
		queues.set(site, next);
		const forget = () => {
			if (queues.get(site) === next) {
				queues.delete(site);
			}
		};
		next.then(forget, forget);
		return next;
	}

	return {
		choice: (site: string) => readItem(area, choiceKey(site), isChoice),
		exclusive,
		image: (remarkId: string) => readItem(area, imageKey(remarkId), isString),
		/** Removes the remarks' screenshots, with their thumbnails. */
		removeImages: (remarkIds: ReadonlyArray<string>) =>
			area.remove(remarkIds.flatMap((id) => [imageKey(id), thumbnailKey(id)])),
		/** Removes the records an earlier version left for some pages. */
		removePages: (addresses: ReadonlyArray<string>) =>
			area.remove(addresses.map((address) => PAGE_PREFIX + address)),
		saveChoice: (site: string, choice: Choice) => area.set({ [choiceKey(site)]: choice }),
		saveImage: (remarkId: string, pngBase64: string) =>
			area.set({ [imageKey(remarkId)]: pngBase64 }),
		saveSettings: (
			site: string,
			{ isFolded, letterKeys, side, toolbar }: Partial<Omit<Settings, "shortcut">>,
		) =>
			exclusive(site, async () => {
				const present = await settings(site);
				const next: SiteSettings = {
					isFolded: isFolded ?? present.isFolded,
					side: side ?? present.side,
					toolbar: toolbar ?? present.toolbar,
				};
				await area.set({ [settingsKey(site)]: next });
				if (letterKeys !== undefined) {
					await area.set({ [LETTER_KEYS]: letterKeys });
				}
				return { ...next, letterKeys: letterKeys ?? present.letterKeys };
			}),
		/** With a choice, both are saved in one write, so the labels always belong to its workspace. */
		saveSite: (site: string, stored: StoredSite, choice?: Choice) =>
			area.set({ [siteKey(site)]: stored, ...(choice && { [choiceKey(site)]: choice }) }),
		saveThumbnail: (remarkId: string, pngBase64: string) =>
			area.set({ [thumbnailKey(remarkId)]: pngBase64 }),
		settings,
		site: async (site: string): Promise<StoredSite> =>
			(await readItem(area, siteKey(site), isStoredSite)) ?? {
				remarks: [],
				send: { phase: "idle" },
				titles: {},
			},
		thumbnail: (remarkId: string) => readItem(area, thumbnailKey(remarkId), isString),
	};
}

/** The unsaved text of each page, in an area that's emptied when Safari quits. */
export function createDrafts(session: StorageArea) {
	return {
		draft: async (address: string): Promise<Draft | null> =>
			(await readItem(session, draftKey(address), isDraft)) ?? null,
		async keepDraft(address: string, draft: Draft | null): Promise<null> {
			await (draft
				? session.set({ [draftKey(address)]: draft })
				: session.remove([draftKey(address)]));
			return null;
		},
	};
}

/** The remark each tab is on its way to, in an area that's emptied when Safari quits. */
export function createSelections(session: StorageArea) {
	return {
		async keepSelection(tabId: number, id: string): Promise<null> {
			await session.set({ [selectionKey(tabId)]: id });
			return null;
		},
		/** Gives it once, so a later reload doesn't scroll to it again. */
		async takeSelection(tabId: number): Promise<string | null> {
			const id = await readItem(session, selectionKey(tabId), isString);
			await session.remove([selectionKey(tabId)]);
			return id ?? null;
		},
	};
}

/** Reads one item, or `undefined` when there's none of the expected type. */
export async function readItem<T>(
	area: StorageArea,
	key: string,
	isExpected: (item: unknown) => item is T,
): Promise<T | undefined> {
	const items = await area.get(key);
	const item = items[key];
	return isExpected(item) ? item : undefined;
}

export function isString(item: unknown): item is string {
	return typeof item === "string";
}

export function isBoolean(item: unknown): item is boolean {
	return typeof item === "boolean";
}

function isObject(item: unknown): item is object {
	return typeof item === "object" && item !== null;
}

function isChoice(item: unknown): item is Choice {
	return isObject(item) && "workspaceId" in item && "projectId" in item && "agentId" in item;
}

function isDraft(item: unknown): item is Draft {
	return isObject(item) && "subject" in item && "comment" in item;
}

function isStoredSite(item: unknown): item is StoredSite {
	return (
		isObject(item) &&
		"remarks" in item &&
		Array.isArray(item.remarks) &&
		"send" in item &&
		"titles" in item
	);
}
