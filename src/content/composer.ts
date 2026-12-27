import { reasonOf } from "./ask.js";
import { button, element } from "./dom.js";

interface Options {
	/** The remark's saved comment, when it's an edit. */
	comment?: string;
	/** What was written before, when it isn't saved. */
	written?: string | undefined;
	/** What the comment is about, shown above it. */
	subject?: HTMLElement | undefined;
	/** Something to know about this comment, shown above the field. Empty when there's nothing. */
	note: string;
	label: string;
	/** Whether the comment can only be read. */
	isLocked?: boolean;
	save: (comment: string) => Promise<void>;
	/** Closes it. What was written is lost. */
	close: () => void;
	/** Deletes the remark. A comment that isn't saved yet has none. */
	remove?: () => Promise<void>;
	/** Called each time the comment is typed in. */
	typed?: () => void;
}

export type Composer = ReturnType<typeof createComposer>;

/** A field to write a comment in. It stays open, with the comment, when saving fails. */
export function createComposer(options: Options) {
	const { close, comment = "", isLocked = false, label, note, remove, save, subject } = options;
	const field = element("textarea", {
		ariaLabel: label,
		readOnly: isLocked,
		rows: 3,
		value: options.written ?? comment,
	});
	field.placeholder = "What should change?";
	const problem = element("p", { className: "problem", hidden: true, role: "alert" });
	const saveButton = button({ className: "primary" }, () => void submit(), "Save");
	const keepButton = button({}, () => setAsking(false), "Keep writing");
	const actions = element("div", { className: "actions" });
	if (isLocked) {
		actions.append(button({}, close, "Close"));
	} else {
		actions.append(
			saveButton,
			button({}, cancel, "Cancel"),
			...(remove
				? [button({ className: "danger delete" }, () => void run(remove), "Delete")]
				: [element("span", { className: "shortcut" }, "⌘↩ saves")]),
		);
	}
	const question = element(
		"div",
		{ ariaLabel: "Discard what you wrote?", className: "question", hidden: true, role: "group" },
		element("p", {}, "Discard what you wrote?"),
		element(
			"div",
			{ className: "actions" },
			button({ className: "danger" }, close, "Discard"),
			keepButton,
		),
	);
	let isRunning = false;

	const isChanged = () => field.value.trim() !== comment;

	function update() {
		saveButton.disabled = isRunning || field.value.trim() === "";
	}

	/** Does what a button asks, and shows why when it can't be done. */
	async function run(work: () => Promise<void>) {
		if (isRunning) {
			return;
		}
		isRunning = true;
		update();
		try {
			await work();
		} catch (error) {
			problem.textContent = reasonOf(error);
			problem.hidden = false;
		}
		isRunning = false;
		update();
	}

	async function submit() {
		const written = field.value.trim();
		if (!isLocked && written !== "") {
			await run(() => save(written));
		}
	}

	function setAsking(isAsking: boolean) {
		question.hidden = !isAsking;
		actions.hidden = isAsking;
		(isAsking ? keepButton : field).focus();
	}

	/** Closes it, but asks first when something would be lost. Asked again, it goes back to the field. */
	function cancel() {
		if (question.hidden && !isChanged()) {
			close();
		} else {
			setAsking(question.hidden === true);
		}
	}

	update();
	return {
		cancel,
		element: element(
			"div",
			{ ariaLabel: label, className: "composer", role: "group" },
			...(subject ? [subject] : []),
			...(note === "" ? [] : [element("p", { className: "quiet" }, note)]),
			field,
			problem,
			actions,
			question,
		),
		focus: () => field.focus(),
		/** Whether closing it would lose something. */
		isChanged,
		submit,
		text: () => field.value,
		/**
		 * Takes what was typed. The interface calls it, since it keeps the field's events from the page before
		 * a listener on the field would run.
		 */
		typed() {
			update();
			options.typed?.();
		},
	};
}
