import type { Storage } from "webextension-polyfill";

import type { Remark, Target } from "../shared/messages.js";

/** The part of a `browser.storage` area the extension uses. */
export type StorageArea = Pick<Storage.StorageArea, "get" | "remove" | "set">;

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
}

/** How the page's last send ended. */
export type StoredSend =
	| { phase: "idle" }
	| { phase: "refused"; reason: string; chat?: Chat }
	| { phase: "unconfirmed"; reason: string; snapshot: Snapshot }
	| { phase: "sent"; url: string; lostImages: number };

export interface StoredPage {
	remarks: Array<Remark>;
	send: StoredSend;
}

export type Store = ReturnType<typeof createStore>;

const choiceKey = (site: string) => `choice:${site}`;
const imageKey = (remarkId: string) => `image:${remarkId}`;
const pageKey = (address: string) => `page:${address}`;

/** Remarks per page address, their screenshots, and choices per site. */
export function createStore(area: StorageArea) {
	return {
		choice: (site: string) => readItem(area, choiceKey(site), isTarget),
		image: (remarkId: string) => readItem(area, imageKey(remarkId), isString),
		page: async (address: string): Promise<StoredPage> =>
			(await readItem(area, pageKey(address), isStoredPage)) ?? {
				remarks: [],
				send: { phase: "idle" },
			},
		removeImages: (remarkIds: ReadonlyArray<string>) => area.remove(remarkIds.map(imageKey)),
		saveChoice: (site: string, target: Target) => area.set({ [choiceKey(site)]: target }),
		saveImage: (remarkId: string, pngBase64: string) =>
			area.set({ [imageKey(remarkId)]: pngBase64 }),
		savePage: (address: string, page: StoredPage) => area.set({ [pageKey(address)]: page }),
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

function isTarget(item: unknown): item is Target {
	return (
		typeof item === "object" &&
		item !== null &&
		"workspaceId" in item &&
		"projectId" in item &&
		"agentId" in item
	);
}

function isStoredPage(item: unknown): item is StoredPage {
	return (
		typeof item === "object" &&
		item !== null &&
		"remarks" in item &&
		Array.isArray(item.remarks) &&
		"send" in item
	);
}
