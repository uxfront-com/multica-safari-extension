import type { Remark } from "../shared/messages.js";
import { findQuote, readPage } from "./quote.js";

const MARK = "multica-review";
const CURRENT = "multica-review-current";

const STYLES = `
::highlight(${MARK}) { background-color: #a4dded; color: #10242d; }
::highlight(${CURRENT}) { background-color: #0b6e8f; color: #fff; }
`;

export type TextMarks = ReturnType<typeof createTextMarks>;

/** Colours the quotes of text remarks. It uses highlights, so the page's HTML stays as it was. */
export function createTextMarks() {
	const styles = new CSSStyleSheet();
	styles.replaceSync(STYLES);
	const marks = new Highlight();
	const current = new Highlight();
	current.priority = 1;
	let ranges = new Map<string, Range>();

	function show() {
		CSS.highlights.set(MARK, marks);
		CSS.highlights.set(CURRENT, current);
	}

	document.adoptedStyleSheets = [...document.adoptedStyleSheets, styles];
	show();

	return {
		hide,
		rangeOf: (id: string) => ranges.get(id),
		remove() {
			hide();
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== styles);
		},
		/** Marks one range more strongly than the others, or none. */
		setCurrent(range: Range | undefined) {
			current.clear();
			if (range) {
				current.add(range);
			}
		},
		show,
		/** Finds each text remark's quote on the page as it is now, and marks it. */
		update(remarks: ReadonlyArray<Remark>) {
			const texts = remarks.filter((remark) => remark.kind === "text");
			ranges = new Map();
			marks.clear();
			if (texts.length === 0) {
				return;
			}
			const page = readPage();
			for (const remark of texts) {
				const range = findQuote(page, remark);
				if (range) {
					ranges.set(remark.id, range);
					marks.add(range);
				}
			}
		},
	};
}

function hide() {
	CSS.highlights.delete(MARK);
	CSS.highlights.delete(CURRENT);
}
