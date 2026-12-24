import type { Remark, SiteView } from "../shared/messages.js";
import type { Ask } from "./ask.js";
import { createComposer } from "./composer.js";
import type { Composer } from "./composer.js";
import { button, drawImage, element, refill } from "./dom.js";

interface Actions {
	ask: Ask;
	/** Takes what the site holds after a change. */
	changed: (view: SiteView) => void;
	failed: (error: unknown) => void;
	isOnPage: (remark: Remark) => boolean;
	select: (remark: Remark) => void;
}

/** Lists the page's remarks, with the numbers they have in the site's review. */
export function createSidebar(actions: Actions) {
	const items = new Map<string, ReturnType<typeof createItem>>();
	const list = element("ol", { className: "remarks" });
	const empty = element(
		"p",
		{ className: "quiet" },
		"No remarks on this page yet. Select some text, or choose “Comment on an area” and drag over what you want to show.",
	);
	const sheet = element(
		"section",
		{ ariaLabel: "Remarks", className: "sheet", hidden: true, tabIndex: -1 },
		element("h2", {}, "Remarks"),
		empty,
		list,
	);

	return {
		/** The edit that holds the focus, if there's one. */
		editorAt: (focused: Element | null): Composer | undefined =>
			[...items.values()].map((item) => item.editor()).find((it) => it?.element.contains(focused)),
		element: sheet,
		hasUnsaved: () => [...items.values()].some((item) => item.editor()?.isChanged()),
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
			for (const remark of remarks) {
				let item = items.get(remark.id);
				if (!item) {
					// Its screenshot can be large, so an item waits until someone looks.
					if (sheet.hidden) {
						continue;
					}
					item = createItem(remark, actions);
					items.set(remark.id, item);
					list.append(item.element);
				}
				item.update(remark, all.indexOf(remark) + 1, locked.includes(remark.id));
			}
		},
	};
}

function createItem(first: Remark, { ask, changed, failed, isOnPage, select }: Actions) {
	let remark = first;
	let editor: Composer | undefined;
	const { id } = first;
	const comment = element("p", { className: "comment" });
	const missing = element("p", { className: "quiet" }, "This text is no longer on the page.");
	const lock = element(
		"p",
		{ className: "quiet" },
		"In a review that's being sent, so it can't change.",
	);
	const subject = button(
		{ className: "subject", title: "Show it on the page" },
		() => select(remark),
		first.kind === "text" ? first.quote : screenshot(() => ask("image", { id }), failed),
	);
	const edit = button({}, startEdit, "Edit");
	const remove = button(
		{},
		() => {
			ask("deleteRemark", { id }).then(changed, failed);
		},
		"Delete",
	);
	const actions = element("div", { className: "actions" }, edit, remove);
	const body = element("div", {}, comment, actions);

	function startEdit() {
		editor = createComposer({
			cancel: stopEdit,
			comment: remark.comment,
			label: "Edit your comment",
			save: async (written) => {
				const view = await ask("editRemark", { comment: written, id });
				stopEdit();
				changed(view);
			},
		});
		refill(body, editor.element);
		editor.focus();
	}

	function stopEdit() {
		editor = undefined;
		body.replaceChildren(comment, actions);
		edit.focus();
	}

	const item = element("li", { className: "remark" }, subject, missing, body, lock);

	return {
		editor: () => editor,
		element: item,
		update(next: Remark, number: number, isLocked: boolean) {
			remark = next;
			item.dataset["number"] = String(number);
			comment.textContent = next.comment;
			missing.hidden = isOnPage(next);
			subject.disabled = !missing.hidden;
			lock.hidden = !isLocked;
			edit.disabled = isLocked;
			remove.disabled = isLocked;
			edit.ariaLabel = `Edit remark ${number}`;
			remove.ariaLabel = `Delete remark ${number}`;
		},
	};
}

/** A canvas that fills in once its screenshot is read. */
export function screenshot(
	read: () => Promise<string>,
	failed: (error: unknown) => void,
): HTMLCanvasElement {
	const canvas = element("canvas", { ariaLabel: "Screenshot", role: "img" });
	read()
		.then((image) => drawImage(canvas, image))
		.catch(failed);
	return canvas;
}
