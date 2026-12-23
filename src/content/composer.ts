import { reasonOf } from "./ask.js";
import { button, element } from "./dom.js";

interface Options {
	/** The remark's present comment, when it's an edit. */
	comment?: string;
	/** What the comment is about, shown above it. */
	subject?: HTMLElement;
	label: string;
	save: (comment: string) => Promise<void>;
	cancel: () => void;
	/** Called each time the comment is typed in. */
	typed?: () => void;
}

export type Composer = ReturnType<typeof createComposer>;

/** A field to write a comment in. It stays open, with the comment, when saving fails. */
export function createComposer({ cancel, comment = "", label, save, subject, typed }: Options) {
	const field = element("textarea", { ariaLabel: label, rows: 3, value: comment });
	field.placeholder = "What should change?";
	const problem = element("p", { className: "problem", hidden: true, role: "alert" });
	const saveButton = button({ className: "primary" }, () => void submit(), "Save");
	const update = () => {
		saveButton.disabled = isSaving || field.value.trim() === "";
	};
	let isSaving = false;

	async function submit() {
		const written = field.value.trim();
		if (isSaving || written === "") {
			return;
		}
		isSaving = true;
		update();
		try {
			await save(written);
		} catch (error) {
			problem.textContent = reasonOf(error);
			problem.hidden = false;
		}
		isSaving = false;
		update();
	}

	update();
	return {
		cancel,
		element: element(
			"div",
			{ ariaLabel: label, className: "composer", role: "group" },
			...(subject ? [subject] : []),
			field,
			problem,
			element(
				"div",
				{ className: "actions" },
				saveButton,
				button({}, cancel, "Cancel"),
				element("span", { className: "shortcut" }, "⌘↩ saves"),
			),
		),
		focus: () => field.focus(),
		/** Whether closing it would lose something. */
		isChanged: () => field.value.trim() !== comment,
		submit,
		/**
		 * Takes what was typed. The interface calls it, since it keeps the field's events from the page before
		 * a listener on the field would run.
		 */
		typed() {
			update();
			typed?.();
		},
	};
}
