import type { Remark } from "../shared/messages.js";
import { findQuote, readPage } from "./quote.js";
import type { PageText } from "./quote.js";

const MARK = "multica-review";
const CURRENT = "multica-review-current";

const STYLES = `
::highlight(${MARK}) { background-color: #a4dded; color: #10242d; }
::highlight(${CURRENT}) { background-color: #0b6e8f; color: #fff; }
`;

interface Mark {
	range: Range;
	/** What the range held when it was found, with any hidden text in it. */
	text: string;
}

export type TextMarks = ReturnType<typeof createTextMarks>;

/** Colours the quotes of text remarks. It uses highlights, so the page's HTML stays as it was. */
export function createTextMarks() {
	const styles = new CSSStyleSheet();
	styles.replaceSync(STYLES);
	const marks = new Highlight();
	const current = new Highlight();
	current.priority = 1;
	let found = new Map<string, Mark>();

	function show() {
		CSS.highlights.set(MARK, marks);
		CSS.highlights.set(CURRENT, current);
	}

	document.adoptedStyleSheets = [...document.adoptedStyleSheets, styles];
	show();

	return {
		hide,
		rangeOf: (id: string) => found.get(id)?.range,
		remove() {
			hide();
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== styles);
		},
		/** Marks one range more strongly than the others, or none. */
		setCurrent(range: Range | undefined) {
			if (range && current.has(range)) {
				return;
			}
			current.clear();
			if (range) {
				current.add(range);
			}
		},
		show,
		/**
		 * Marks each text remark's quote on the page as it is now. A mark that's still right stays untouched, since
		 * WebKit can drop one from the screen for a moment when it's removed and added again. The page is only read
		 * when a quote has none.
		 */
		update(remarks: ReadonlyArray<Remark>) {
			let page: PageText | undefined;
			const next = new Map<string, Mark>();
			for (const remark of remarks) {
				if (remark.kind !== "text") {
					continue;
				}
				const before = found.get(remark.id);
				if (before && isRight(before)) {
					next.set(remark.id, before);
					continue;
				}
				page ??= readPage();
				const range = findQuote(page, remark);
				if (range) {
					next.set(remark.id, { range, text: range.toString() });
				}
			}
			for (const [id, mark] of found) {
				if (next.get(id) !== mark) {
					marks.delete(mark.range);
				}
			}
			for (const { range } of next.values()) {
				marks.add(range);
			}
			found = next;
		},
	};
}

function hide() {
	CSS.highlights.delete(MARK);
	CSS.highlights.delete(CURRENT);
}

/** Whether a mark still holds the text it was made on, and shows. */
const isRight = ({ range, text }: Mark) =>
	range.toString() === text && range.getClientRects().length > 0;
