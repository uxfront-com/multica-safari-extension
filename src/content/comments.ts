import type { Draft, Remark, Requests, SiteView, Subject } from "../shared/messages.js";
import { reasonOf } from "./ask.js";
import type { Ask } from "./ask.js";
import { createComposer } from "./composer.js";
import type { Composer } from "./composer.js";
import { element } from "./dom.js";
import { nameOf } from "./element.js";
import { readEnvironment } from "./environment.js";
import { LOCKED } from "./panel.js";
import { screenshot } from "./picture.js";
import { findPlace } from "./pins.js";
import { bringIntoView } from "./place.js";
import type { Place } from "./place.js";

/** How many checks unsaved text waits for its subject, since an app can draw its page after it loads. */
const WAITING_CHECKS = 10;

const GONE = "What this was about is no longer on the page.";
const NEW_AGAIN = "The remark you were editing can't change any more, so this saves as a new one.";

const LABELS: Record<Subject["kind"], string> = {
	area: "Comment on the area",
	element: "Comment on the element",
	text: "Comment on the selected text",
};

export interface Picture {
	pngBase64: string;
	/** Whether it leaves out some of its subject. */
	isPart: boolean;
}

/** The comment that's open. */
export interface OpenComment {
	composer: Composer;
	subject: Subject;
	/** What it's about, when the page has it. */
	place: Place | undefined;
	/** The saved remark it edits, if it isn't a new one. */
	remarkId: string | undefined;
	/** Whether it's in the remark's row of the list, and not beside its pin. */
	isInRow: boolean;
	isSaving: boolean;
}

/** What a comment opens with. */
interface Beginning {
	written?: string | undefined;
	note?: string | undefined;
}

interface Actions {
	ask: Ask;
	announce: (text: string) => void;
	fail: (error: unknown) => void;
	view: () => SiteView;
	/** Takes what the site holds after a change. */
	changed: (view: SiteView) => void;
	placeOf: (remark: Remark) => Place | undefined;
	/** Ties a remark that was just made to the element it was made on. */
	made: (id: string, place: Place | undefined) => void;
	takePicture: (place: Place) => Promise<Picture>;
	/** What was typed while the picture was taken. */
	typedAhead: () => string;
	/** A remark was deleted, and can be put back for a while. */
	deleted: (id: string) => void;
	/** Whether the page moved to another address that the view doesn't have yet. */
	hasMoved: () => boolean;
	/** Puts an open comment in the interface. */
	show: (open: OpenComment) => void;
	/** Takes a closed comment out of the interface. */
	hide: (closed: OpenComment) => void;
	/** The text of the open comment changed. */
	typed: () => void;
	/** Moves the focus once a comment is done. */
	focusAfter: (done: "cancelled" | "deleted" | "saved", closed: OpenComment) => void;
}

export type Comments = ReturnType<typeof createComments>;

/** The comment that's being written, for a new remark or a saved one. There's one at a time. */
export function createComments(actions: Actions) {
	const { announce, ask, changed, fail, focusAfter, view } = actions;
	let open: OpenComment | undefined;
	/** Unsaved text from before a reload, until its subject is on the page. */
	let waiting: { checks: number; draft: Draft } | undefined;
	/** Whether a new comment's picture is being taken. */
	let isStarting = false;
	let isEnded = false;

	const hasUnsaved = () => open?.composer.isChanged() === true;
	const find = (id: string | undefined) => view().remarks.find((remark) => remark.id === id);
	const numberOf = (id: string) => view().remarks.findIndex((remark) => remark.id === id) + 1;

	function isLocked(id: string): boolean {
		const { send } = view();
		return "lockedIds" in send && send.lockedIds.includes(id);
	}

	function show(next: OpenComment) {
		open = next;
		actions.show(next);
		next.composer.focus();
	}

	function close() {
		if (open) {
			const closed = open;
			open = undefined;
			actions.hide(closed);
		}
	}

	/** Closes a comment for good, and moves the focus. */
	function finish(mine: OpenComment, done: "cancelled" | "deleted") {
		keepDraft(null);
		close();
		focusAfter(done, mine);
	}

	function keepDraft(draft: Draft | null) {
		ask("keepDraft", { draft }).catch(fail);
	}

	/** Keeps what's written for when the page comes back, or forgets it when there's nothing to lose. */
	function keepText() {
		// What was kept before a move belongs to the page the person left.
		if (!open || actions.hasMoved()) {
			return;
		}
		const { composer, remarkId, subject } = open;
		if (!composer.isChanged()) {
			keepDraft(null);
			return;
		}
		const draft: Draft = { comment: composer.text(), subject };
		if (remarkId !== undefined) {
			draft.remarkId = remarkId;
		}
		keepDraft(draft);
	}

	function typed() {
		keepText();
		actions.typed();
	}

	/** Opens unsaved text again on its subject. It waits a while for a subject that isn't there yet. */
	function openWaiting(isLast = false) {
		if (!waiting || isStarting) {
			return;
		}
		const { comment: written, remarkId, subject } = waiting.draft;
		const remark = find(remarkId);
		// The list can edit a remark of another page, whose place isn't here.
		const isElsewhere = remark !== undefined && remark.address !== view().address;
		const place = isElsewhere ? undefined : findPlace(subject);
		if (!place && !isElsewhere && waiting.checks > 0 && !isLast) {
			waiting.checks -= 1;
			return;
		}
		waiting = undefined;
		if (remark && !isLocked(remark.id)) {
			if (place) {
				bringIntoView(place);
			}
			edit(remark, { written });
			return;
		}
		const note = remarkId === undefined ? undefined : NEW_AGAIN;
		start(subject, place, { note, written }).catch(fail);
	}

	/** Whether another comment can open. If not, it goes back to the one that isn't saved. */
	function canStart(): boolean {
		if (isStarting) {
			return false;
		}
		if (waiting) {
			openWaiting(true);
			return false;
		}
		if (open && hasUnsaved()) {
			open.composer.focus();
			return false;
		}
		return true;
	}

	/** Takes a picture of what a new comment is about, then opens the comment beside it. */
	async function start(
		subject: Subject,
		place: Place | undefined,
		{ note, written = "" }: Beginning = {},
	) {
		close();
		const { address } = view();
		const environment = readEnvironment();
		let picture: Picture | undefined;
		let problem: unknown;
		if (place) {
			isStarting = true;
			try {
				picture = await actions.takePicture(place);
			} catch (error) {
				problem = error;
			}
			isStarting = false;
		}
		if (isEnded || view().address !== address) {
			return;
		}
		const remark = { environment, subject, ...picture };
		const notes = [place ? undefined : GONE, note].filter((each) => each !== undefined);
		const mine: OpenComment = {
			composer: createComposer({
				close: () => finish(mine, "cancelled"),
				label: LABELS[subject.kind],
				note: notes.join(" "),
				save: (comment) => saveNew(mine, { ...remark, comment }),
				subject: subjectView(subject, picture, fail),
				typed,
				written: written + actions.typedAhead(),
			}),
			isInRow: false,
			isSaving: false,
			place,
			remarkId: undefined,
			subject,
		};
		show(mine);
		if (hasUnsaved()) {
			keepText();
		}
		if (problem !== undefined) {
			fail(`This remark has no screenshot. ${reasonOf(problem)}`);
		}
	}

	async function saveNew(mine: OpenComment, remark: Omit<Requests["addRemark"]["input"], "title">) {
		await saving(mine, remark.comment, async () => {
			const next = await ask("addRemark", { ...remark, title: document.title });
			if (open !== mine) {
				// The page moved on during the save, and a comment on the new page may be open.
				changed(next);
				return;
			}
			close();
			const added = next.remarks.at(-1);
			if (added) {
				actions.made(added.id, mine.place);
			}
			changed(next);
			announce(`Remark ${next.remarks.length} saved`);
			focusAfter("saved", mine);
		});
	}

	/** Saves a comment. Its kept text goes first, or it would open again on a page the person left meanwhile. */
	async function saving(mine: OpenComment, written: string, save: () => Promise<void>) {
		mine.isSaving = true;
		keepDraft(null);
		try {
			await save();
		} catch (error) {
			if (open !== mine) {
				fail(`The comment “${written}” wasn't saved. ${reasonOf(error)}`);
				return;
			}
			keepText();
			throw error;
		} finally {
			mine.isSaving = false;
		}
	}

	/** Opens a saved remark's comment, beside its pin or in its row of the list. */
	function edit(
		remark: Remark,
		{ isInRow = false, written }: { isInRow?: boolean; written?: string } = {},
	) {
		if (open?.remarkId === remark.id) {
			open.composer.focus();
			return;
		}
		if (!canStart()) {
			return;
		}
		close();
		const { id } = remark;
		const isReadOnly = isLocked(id);
		const mine: OpenComment = {
			composer: createComposer({
				close: () => finish(mine, "cancelled"),
				comment: remark.comment,
				isLocked: isReadOnly,
				label: isReadOnly ? "Your comment" : "Edit your comment",
				note: isReadOnly ? LOCKED : "",
				remove: () => remove(id),
				save: (comment) => saveEdit(mine, { comment, id }),
				// Its row shows what it's about already.
				subject: isInRow ? undefined : subjectView(remark, undefined, fail),
				typed,
				written,
			}),
			isInRow,
			isSaving: false,
			place: actions.placeOf(remark),
			remarkId: id,
			subject: subjectOf(remark),
		};
		show(mine);
	}

	async function saveEdit(mine: OpenComment, input: Requests["editRemark"]["input"]) {
		await saving(mine, input.comment, async () => {
			const next = await ask("editRemark", input);
			if (open !== mine) {
				changed(next);
				return;
			}
			close();
			changed(next);
			announce(`Remark ${numberOf(input.id)} saved`);
			focusAfter("saved", mine);
		});
	}

	/** Deletes a remark at once. It can be put back for a while. */
	async function remove(id: string) {
		const number = numberOf(id);
		const next = await ask("deleteRemark", { id });
		if (open?.remarkId === id) {
			finish(open, "deleted");
		}
		changed(next);
		actions.deleted(id);
		announce(`Remark ${number} deleted`);
	}

	return {
		canStart,
		/** Closes what's open when nothing in it would be lost. */
		closeUnchanged() {
			if (!hasUnsaved()) {
				close();
			}
		},
		edit,
		/** Stops anything that's under way from opening. */
		end() {
			isEnded = true;
		},
		hasUnsaved,
		/** Keeps the text of an edit whose remark was sent or deleted meanwhile, as a new comment. */
		leaveLostRemark() {
			if (!open?.remarkId || open.isSaving || find(open.remarkId)) {
				return;
			}
			const { composer, place, subject } = open;
			const written = composer.isChanged() ? composer.text() : undefined;
			close();
			if (written !== undefined) {
				start(subject, place, { note: NEW_AGAIN, written }).catch(fail);
			}
		},
		/** Closes the comment of a page the person left, and says whether it held text that's kept for that page. */
		leavePage(): boolean {
			const isKept = hasUnsaved() && open?.isSaving === false;
			close();
			waiting = undefined;
			return isKept;
		},
		open: () => open,
		openWaiting,
		/** Reads the unsaved text of the page that's open now, and opens it again. */
		async readDraft() {
			const { address } = view();
			const draft = await ask("draft", {});
			if (draft && !open && !isStarting && view().address === address && !isEnded) {
				waiting = { checks: WAITING_CHECKS, draft };
				openWaiting();
			}
		},
		remove,
		start,
	};
}

/** Shows what a comment is about. */
function subjectView(
	subject: Subject,
	picture: Picture | undefined,
	failed: (error: unknown) => void,
): HTMLElement {
	if (subject.kind === "text") {
		return element("blockquote", {}, subject.quote);
	}
	if (subject.kind === "area" && picture) {
		return screenshot(async () => picture.pngBase64, failed);
	}
	const name = subject.kind === "area" ? "An area of the page" : nameOf(subject);
	return element("p", { className: "about" }, name);
}

function subjectOf(remark: Remark): Subject {
	switch (remark.kind) {
		case "area": {
			const { area, kind } = remark;
			return { area, kind };
		}
		case "element": {
			const { kind, role, selector, text } = remark;
			return { kind, role, selector, text };
		}
		case "text": {
			const { after, before, kind, quote } = remark;
			return { after, before, kind, quote };
		}
	}
}
