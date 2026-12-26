import type { Remark, SiteView } from "../shared/messages.js";
import type { Ask } from "./ask.js";
import { button, element, refill } from "./dom.js";
import { nameOf } from "./element.js";
import { screenshot } from "./picture.js";

interface Actions {
	ask: Ask;
	failed: (error: unknown) => void;
	isOnPage: (remark: Remark) => boolean;
	/** Scrolls the page to what a remark is about. */
	select: (remark: Remark) => void;
	edit: (remark: Remark) => void;
	remove: (remark: Remark) => void;
	/** Shows a remark's screenshot at its full size. */
	openPicture: (remark: Remark) => void;
	setLetterKeys: (isOn: boolean) => void;
}

/** Lists the page's remarks, with the numbers they have in the site's review. */
export function createSidebar(actions: Actions) {
	const items = new Map<string, ReturnType<typeof createItem>>();
	const list = element("ol", { className: "remarks" });
	const empty = element(
		"p",
		{ className: "quiet" },
		"No remarks on this page yet. Choose “Comment”, then click anything on the page.",
	);
	const letterKeys = element("input", { type: "checkbox" });
	letterKeys.setAttribute("role", "switch");
	letterKeys.addEventListener("change", () => actions.setLetterKeys(letterKeys.checked));
	const sheet = element(
		"section",
		{ ariaLabel: "Remarks", className: "sheet", hidden: true, tabIndex: -1 },
		element("h2", {}, "Remarks"),
		empty,
		list,
		element(
			"label",
			{ className: "switch" },
			element(
				"span",
				{},
				"Letter shortcuts",
				element("small", {}, "C to comment, R for this list"),
			),
			letterKeys,
		),
	);

	return {
		element: sheet,
		/** Focuses a remark's "Edit" button, and says whether it's there. */
		focusEdit: (id: string) => items.get(id)?.focusEdit() ?? false,
		/** Shows an editor in place of a remark's comment, or the comment again. */
		setEditor: (id: string, editor: HTMLElement | undefined) => items.get(id)?.setEditor(editor),
		setLetterKeys(isOn: boolean) {
			letterKeys.checked = isOn;
		},
		update({ address, remarks: all, send }: SiteView) {
			const remarks = all.filter((remark) => remark.address === address);
			const locked = "lockedIds" in send ? send.lockedIds : [];
			empty.hidden = remarks.length > 0;
			for (const [id, item] of items) {
				if (!remarks.some((remark) => remark.id === id)) {
					if (item.element.matches(":focus-within")) {
						sheet.focus();
					}
					item.element.remove();
					items.delete(id);
				}
			}
			// Its screenshot can be large, so an item waits until someone looks.
			for (const [index, remark] of remarks.entries()) {
				let item = items.get(remark.id);
				if (!item) {
					if (sheet.hidden) {
						continue;
					}
					item = createItem(remark, actions);
					items.set(remark.id, item);
					// A remark that was put back goes in its own place.
					const after = remarks.slice(index + 1).find(({ id }) => items.has(id));
					list.insertBefore(item.element, (after && items.get(after.id)?.element) ?? null);
				}
				item.update(remark, all.indexOf(remark) + 1, locked.includes(remark.id));
			}
		},
	};
}

function createItem(first: Remark, actions: Actions) {
	const { ask, edit, failed, isOnPage, openPicture, remove, select } = actions;
	let remark = first;
	const comment = element("p", { className: "comment" });
	const missing = element("p", { className: "quiet" }, MISSING[first.kind]);
	const lock = element("p", { className: "quiet" }, LOCKED);
	const subject = button(
		{ className: "subject", title: "Show it on the page" },
		() => select(remark),
		subjectName(first),
	);
	const picture =
		first.picture === "none"
			? undefined
			: button(
					{ className: "thumbnail", title: "Open the screenshot" },
					showPicture,
					screenshot(() => ask("image", { id: first.id }), failed),
				);
	function showPicture() {
		// Safari focuses no button on a click, and the focus comes back here once the picture closes.
		picture?.focus();
		openPicture(remark);
	}
	const editButton = button({}, () => edit(remark), "Edit");
	const removeButton = button({}, () => remove(remark), "Delete");
	const row = element("div", { className: "actions" }, editButton, removeButton);
	const body = element("div", {}, comment, row);
	const item = element(
		"li",
		{ className: "remark" },
		subject,
		missing,
		...(picture ? [picture] : []),
		body,
		lock,
	);

	return {
		element: item,
		focusEdit(): boolean {
			editButton.focus();
			return editButton.matches(":focus");
		},
		setEditor(editor: HTMLElement | undefined) {
			refill(body, ...(editor ? [editor] : [comment, row]));
		},
		update(next: Remark, number: number, isLocked: boolean) {
			remark = next;
			item.dataset["number"] = String(number);
			comment.textContent = next.comment;
			missing.hidden = isOnPage(next);
			subject.disabled = !missing.hidden;
			lock.hidden = !isLocked;
			editButton.disabled = isLocked;
			removeButton.disabled = isLocked;
			editButton.ariaLabel = `Edit remark ${number}`;
			removeButton.ariaLabel = `Delete remark ${number}`;
			if (picture) {
				picture.ariaLabel = `Open the screenshot of remark ${number}`;
			}
		},
	};
}

export const LOCKED = "In a review that's being sent, so it can't change.";

const MISSING: Record<Remark["kind"], string> = {
	area: "",
	element: "This element is no longer on the page.",
	text: "This text is no longer on the page.",
};

/** What a remark is about, in words. */
function subjectName(remark: Remark): string {
	switch (remark.kind) {
		case "area":
			return "An area of the page";
		case "element":
			return nameOf(remark);
		case "text":
			return remark.quote;
	}
}
