import type { Remark, SiteView } from "../shared/messages.js";
import type { Ask } from "./ask.js";
import { button, element, refill } from "./dom.js";
import { createDrag } from "./drag.js";
import { nameOf } from "./element.js";
import { icon } from "./icons.js";
import type { IconName } from "./icons.js";
import { screenshot } from "./picture.js";
import { setTip } from "./tooltip.js";

export type Side = "left" | "right";

interface Actions {
	ask: Ask;
	failed: (error: unknown) => void;
	/** Whether the page still has what one of its own remarks is about. */
	isOnPage: (remark: Remark) => boolean;
	/** Goes to a remark: its place on this page, or the page it's on. */
	open: (remark: Remark) => void;
	/** Shows a remark's place when the arrow keys reach its row. It never leaves the page. */
	reach: (remark: Remark) => void;
	edit: (remark: Remark) => void;
	remove: (remark: Remark) => void;
	/** Shows a remark's screenshot at its full size. */
	openPicture: (remark: Remark) => void;
	setLetterKeys: (isOn: boolean) => void;
	setSide: (side: Side) => void;
	/** Whether the window is wide enough for the panel to have a side. */
	hasSides: () => boolean;
	collapse: () => void;
}

type Row = ReturnType<typeof createRow>;

/** The site's remarks, grouped by page, with the numbers they have in its review. */
export function createPanel(actions: Actions) {
	const rows = new Map<string, Row>();
	const groups = new Map<string, ReturnType<typeof createGroup>>();
	const emptyText = element("p", { className: "quiet empty" });
	const letterKeys = element("input", { tabIndex: 0, type: "checkbox" });
	letterKeys.setAttribute("role", "switch");
	letterKeys.addEventListener("change", () => actions.setLetterKeys(letterKeys.checked));
	const switchSides = button(
		{ ariaLabel: "Move to the other side", className: "icon-button" },
		() => actions.setSide(side === "left" ? "right" : "left"),
		icon("switchSides"),
	);
	setTip(switchSides, "Move to the other side");
	const collapse = button(
		{ ariaLabel: "Collapse", className: "icon-button collapse" },
		actions.collapse,
		icon("collapse"),
	);
	const heading = element("h2", {}, "Remarks");
	const list = element("div", { className: "pages" });
	const panel = element(
		"section",
		{ ariaLabel: "Remarks", className: "panel", hidden: true, tabIndex: -1 },
		element("header", {}, heading, switchSides, collapse),
		list,
		element(
			"label",
			{ className: "switch" },
			element(
				"span",
				{},
				"Letter shortcuts",
				element("small", {}, "C to comment, R for this panel"),
			),
			letterKeys,
		),
	);
	const drag = createDrag(heading, panel, {
		canStart: actions.hasSides,
		drop: (pointerX) => {
			const next = pointerX < innerWidth / 2 ? "left" : "right";
			if (next !== side) {
				actions.setSide(next);
			}
		},
	});
	let side: Side = "right";
	let current: string | undefined;

	/** The rows as they're listed. */
	const listed = () =>
		[...list.querySelectorAll<HTMLElement>(".remark")].flatMap(({ dataset }) => {
			const row = rows.get(dataset["id"] ?? "");
			return row ? [row] : [];
		});

	/** The list is one stop for the Tab key, with the controls of the row it's on. */
	function setStop() {
		const all = listed();
		const stop = all.find((row) => row.id === current) ?? all[0];
		for (const row of all) {
			row.setStop(row === stop);
		}
	}

	/** Scrolls the list, and never the page, until a row is in view. */
	function reveal({ element: item }: Row) {
		const { bottom, top } = item.getBoundingClientRect();
		const view = list.getBoundingClientRect();
		if (top < view.top || bottom > view.bottom) {
			list.scrollTop +=
				top < view.top ? top - view.top : Math.min(bottom - view.bottom, top - view.top);
		}
	}

	function setCurrent(id: string | undefined) {
		const isNew = id !== current;
		current = id;
		for (const row of rows.values()) {
			row.setCurrent(row.id === id);
		}
		const row = id === undefined ? undefined : rows.get(id);
		if (row && isNew && !panel.hidden) {
			reveal(row);
		}
		setStop();
	}

	return {
		element: panel,
		/** Focuses what a remark's editor was opened from, and says whether it's there. */
		focusOpener: (id: string) => rows.get(id)?.focusOpener() ?? false,
		focusRow(id: string) {
			rows.get(id)?.focus();
		},
		isDragged: drag.isHeld,
		/** Does what a key means in the list, and says whether it meant anything. */
		key({ altKey, ctrlKey, key, metaKey }: KeyboardEvent): boolean {
			const all = listed();
			const inside = all.find((row) => row.element.matches(":focus-within"));
			if (altKey || ctrlKey || metaKey || (!inside && !panel.matches(":focus"))) {
				return false;
			}
			const step = { ArrowDown: 1, ArrowUp: -1 }[key];
			if (step !== undefined) {
				const from = inside ?? all.find((row) => row.id === current);
				const next = from ? all[all.indexOf(from) + step] : all.at(step === 1 ? 0 : -1);
				if (next) {
					next.focus();
					actions.reach(next.remark());
				}
				return true;
			}
			if (!inside?.isFocused()) {
				return false;
			}
			if (key === "Enter") {
				inside.enter();
				return true;
			}
			// A Mac's delete key is Backspace.
			if (key === "Delete" || key === "Backspace") {
				inside.remove();
				return true;
			}
			return false;
		},
		/** Lights the rows of the remarks that are pointed at or have the focus. */
		light(ids: ReadonlySet<string>) {
			for (const row of rows.values()) {
				row.element.classList.toggle("is-lit", ids.has(row.id));
			}
		},
		setCurrent,
		/** Shows an editor in place of a remark's comment, or the comment again. */
		setEditor: (id: string, editor: HTMLElement | undefined) => rows.get(id)?.setEditor(editor),
		setLetterKeys(isOn: boolean) {
			letterKeys.checked = isOn;
			setTip(collapse, "Collapse", isOn ? "R" : "");
			emptyText.textContent = `Press ${isOn ? "C" : "⌥C"}, then click anything on the page.`;
		},
		setSide(next: Side) {
			side = next;
		},
		update({ address, remarks, send, titles }: SiteView) {
			if (address === "") {
				// The site's review isn't read yet.
				return;
			}
			const locked = "lockedIds" in send ? send.lockedIds : [];
			const before = listed();
			const focused = before.findIndex((row) => row.element.matches(":focus-within"));
			for (const id of rows.keys()) {
				if (!remarks.some((remark) => remark.id === id)) {
					rows.delete(id);
				}
			}
			for (const [index, remark] of remarks.entries()) {
				let row = rows.get(remark.id);
				if (!row) {
					// Its thumbnail may have to be made, so a row waits until someone looks.
					if (panel.hidden) {
						continue;
					}
					row = createRow(remark, actions);
					rows.set(remark.id, row);
				}
				row.update(remark, {
					isHere: remark.address === address,
					isLocked: locked.includes(remark.id),
					number: index + 1,
				});
			}
			const pages = [...new Set([address, ...remarks.map((remark) => remark.address)])];
			for (const page of groups.keys()) {
				if (!pages.includes(page)) {
					groups.delete(page);
				}
			}
			const shown = pages.map((page) => {
				const group = groups.get(page) ?? createGroup(page);
				groups.set(page, group);
				const own = remarks.filter((remark) => remark.address === page);
				group.update({
					hasOthers: pages.length > 1,
					isHere: page === address,
					rows: own.flatMap(({ id }) => rows.get(id)?.element ?? []),
					title: titles[page] ?? "",
				});
				return page === address && own.length === 0 ? [group.element, emptyText] : [group.element];
			});
			refill(list, ...shown.flat());
			const lost = before[focused];
			if (lost && !rows.has(lost.id)) {
				// On to the next one, as after any item that's deleted from a list.
				const all = listed();
				const next = all[Math.min(focused, all.length - 1)];
				if (next) {
					next.focus();
				} else {
					panel.focus();
				}
			}
			setCurrent(current);
		},
	};
}

/** One page's remarks, under its title. */
function createGroup(address: string) {
	const { pathname, search, hash } = new URL(address);
	const path = pathname + search + hash;
	const name = element("span", { className: "page-name" });
	const heading = element("h3", {}, name, element("small", {}, path));
	const items = element("ol", { className: "remarks" });
	const group = element("div", { role: "group" }, heading, items);
	return {
		element: group,
		update({
			hasOthers,
			isHere,
			rows,
			title,
		}: {
			hasOthers: boolean;
			isHere: boolean;
			rows: Array<HTMLElement>;
			title: string;
		}) {
			name.textContent = isHere ? "This page" : title || path;
			// With one page only, there's nothing to tell apart.
			heading.hidden = !hasOthers;
			group.ariaLabel = isHere ? "This page" : title || path;
			items.hidden = rows.length === 0;
			refill(items, ...rows);
		},
	};
}

interface RowState {
	number: number;
	/** Whether it's on the page that's open. */
	isHere: boolean;
	/** Whether it's in a review that's being sent. */
	isLocked: boolean;
}

function createRow(first: Remark, actions: Actions) {
	const { ask, edit, failed, isOnPage, open, openPicture, remove } = actions;
	const { id } = first;
	const name = subjectName(first);
	let remark = first;
	let state: RowState = { isHere: true, isLocked: false, number: 0 };
	/** What the editor was opened from. */
	let opener: HTMLElement | undefined;

	const subject = button(
		{ className: "subject" },
		() => {
			// Safari focuses no button on a click, and the arrow keys go on from here.
			subject.focus();
			open(remark);
		},
		element("span", { className: "clamp" }, name),
	);
	const comment = button({ className: "comment", tabIndex: -1 }, () => editFrom(subject));
	const missing = note("gone", MISSING[first.kind]);
	const lock = note("lock", LOCKED);
	const words = element("div", { className: "words" }, subject, comment, missing, lock);
	const picture =
		first.picture === "none"
			? undefined
			: button(
					{ className: "thumbnail" },
					showPicture,
					screenshot(() => ask("thumbnail", { id }), failed),
				);
	function showPicture() {
		// The focus comes back here once the picture closes.
		picture?.focus();
		openPicture(remark);
	}
	const editButton = button({ className: "icon-button" }, () => editFrom(editButton), icon("edit"));
	setTip(editButton, "Edit");
	const removeButton = button({ className: "icon-button" }, () => remove(remark), icon("delete"));
	setTip(removeButton, "Delete");
	if (picture) {
		setTip(picture, "Open the screenshot");
	}
	const item = element(
		"li",
		{ className: "remark" },
		words,
		...(picture ? [picture] : []),
		element("div", { className: "row-actions" }, editButton, removeButton),
	);
	item.dataset["id"] = id;
	item.addEventListener("click", (event) => {
		// The controls in the row do something else.
		const isOnRow = [item, words, missing, lock].some((part) => part === event.target);
		if (event.isTrusted && isOnRow) {
			subject.focus();
			open(remark);
		}
	});

	function editFrom(control: HTMLElement) {
		opener = control;
		edit(remark);
	}

	return {
		element: item,
		/** What Return does on the row. A remark of another page is best changed where its place shows. */
		enter() {
			if (state.isHere && !state.isLocked) {
				editFrom(subject);
			} else {
				open(remark);
			}
		},
		focus() {
			subject.focus({ preventScroll: true });
		},
		focusOpener(): boolean {
			const target = opener ?? editButton;
			target.focus();
			return target.matches(":focus");
		},
		id,
		isFocused: () => subject.matches(":focus"),
		remark: () => remark,
		remove() {
			if (!state.isLocked) {
				remove(remark);
			}
		},
		setCurrent(isCurrent: boolean) {
			item.classList.toggle("current", isCurrent);
			if (isCurrent) {
				subject.setAttribute("aria-current", "true");
			} else {
				subject.removeAttribute("aria-current");
			}
		},
		setEditor(editor: HTMLElement | undefined) {
			item.classList.toggle("is-edited", editor !== undefined);
			refill(words, subject, editor ?? comment, missing, lock);
		},
		setStop(isStop: boolean) {
			for (const control of [subject, picture, editButton, removeButton]) {
				if (control) {
					control.tabIndex = isStop ? 0 : -1;
				}
			}
		},
		update(next: Remark, nextState: RowState) {
			remark = next;
			state = nextState;
			const { isHere, isLocked, number } = state;
			item.dataset["number"] = String(number);
			comment.textContent = next.comment;
			comment.disabled = isLocked;
			subject.ariaLabel = `${number}. ${name}: ${next.comment}`;
			missing.hidden = !isHere || isOnPage(next);
			lock.hidden = !isLocked;
			if (isHere) {
				delete subject.dataset["tip"];
			} else {
				setTip(subject, "Open its page");
			}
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

const note = (mark: IconName, text: string) =>
	element("p", { className: "quiet note" }, icon(mark), text);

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
