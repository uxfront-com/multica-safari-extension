import type { AreaSubject, TextSubject } from "../shared/messages.js";
import { siteOf } from "./address.js";
import { isBoolean, PAGE_PREFIX, readItem } from "./store.js";
import type {
	Snapshot,
	StorageArea,
	Store,
	StoredRemark,
	StoredSend,
	StoredSite,
} from "./store.js";

/** What versions up to 0.1.0 kept for each page. */
interface OldPage {
	remarks: Array<(TextSubject | AreaSubject) & { id: string; comment: string }>;
	send:
		| { phase: "idle" | "refused" | "sent" }
		| { phase: "unconfirmed"; reason: string; snapshot: Snapshot };
}

/** Set once every page has moved, so later starts read nothing. */
const HAS_MOVED = "pagesMoved";

/**
 * Moves the remarks an earlier version kept for each page into one record for each site. The old records stay,
 * so that version can be put back. Each site moves in one write, so a move that stops halfway goes on from there.
 */
export async function movePages(area: StorageArea, store: Store): Promise<void> {
	if (await readItem(area, HAS_MOVED, isBoolean)) {
		return;
	}
	const sites = new Map<string, Map<string, OldPage>>();
	for (const [key, item] of Object.entries(await readPages(area))) {
		if (key.startsWith(PAGE_PREFIX) && isOldPage(item)) {
			const address = key.slice(PAGE_PREFIX.length);
			const site = siteOf(address);
			sites.set(site, (sites.get(site) ?? new Map<string, OldPage>()).set(address, item));
		}
	}
	for (const [site, pages] of sites) {
		const stored = await store.site(site);
		for (const address of stored.movedFrom ?? []) {
			pages.delete(address);
		}
		if (pages.size > 0) {
			await store.saveSite(site, withPages(stored, pages));
		}
	}
	await area.set({ [HAS_MOVED]: true });
}

/** Reads the old records. Without `getKeys`, that takes a read of everything, screenshots included. */
async function readPages(area: StorageArea): Promise<Record<string, unknown>> {
	if (!area.getKeys) {
		return area.get(null);
	}
	const keys = await area.getKeys();
	return area.get(keys.filter((key) => key.startsWith(PAGE_PREFIX)));
}

/** Puts the pages' remarks ahead of the site's own, which are newer. */
function withPages(site: StoredSite, pages: ReadonlyMap<string, OldPage>): StoredSite {
	const remarks: Array<StoredRemark> = [];
	const unconfirmed: Array<StoredSend & { phase: "unconfirmed" }> = [];
	for (const [address, page] of pages) {
		for (const remark of page.remarks) {
			remarks.push({ ...remark, address, picture: remark.kind === "area" ? "whole" : "none" });
		}
		if (page.send.phase === "unconfirmed") {
			const { reason, snapshot } = page.send;
			unconfirmed.push({
				phase: "unconfirmed",
				reason,
				snapshots: [{ ...snapshot, isMoved: true }],
			});
		}
	}
	if (site.send.phase === "unconfirmed") {
		unconfirmed.push(site.send);
	}
	const [first] = unconfirmed;
	return {
		...site,
		movedFrom: [...(site.movedFrom ?? []), ...pages.keys()],
		remarks: [...remarks, ...site.remarks],
		send: first
			? { ...first, snapshots: unconfirmed.flatMap(({ snapshots }) => snapshots) }
			: site.send,
	};
}

function isOldPage(item: unknown): item is OldPage {
	return (
		typeof item === "object" &&
		item !== null &&
		"remarks" in item &&
		Array.isArray(item.remarks) &&
		"send" in item
	);
}
