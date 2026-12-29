import type { Remark } from "../shared/messages.js";
import { findQuote, hasSurroundings, readPage } from "./quote.js";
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
	/** Whether it's among the words that surrounded the quote. If not, the right copy may still come. */
	isSure: boolean;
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
		isSure: (id: string) => found.get(id)?.isSure === true,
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
		 * when a quote has none, or one that isn't among the words it was.
		 */
		update(remarks: ReadonlyArray<Remark>) {
			let page: PageText | undefined;
			const next = new Map<string, Mark>();
			for (const remark of remarks) {
				if (remark.kind !== "text") {
					continue;
				}
				const before = found.get(remark.id);
				const isRight = before !== undefined && holdsItsText(before);
				if (isRight && hasSurroundings(before.range, remark)) {
					next.set(remark.id, { ...before, isSure: true });
					continue;
				}
				page ??= readPage();
				const best = findQuote(page, remark);
				if (best) {
					const range = isRight && isSame(before.range, best) ? before.range : best;
					const isSure = hasSurroundings(range, remark);
					next.set(remark.id, { isSure, range, text: range.toString() });
				}
			}
			for (const [id, { range }] of found) {
				if (next.get(id)?.range !== range) {
					marks.delete(range);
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
const holdsItsText = ({ range, text }: Mark) =>
	range.toString() === text && range.getClientRects().length > 0;

function isSame(one: Range, other: Range): boolean {
	return (
		one.startContainer === other.startContainer &&
		one.startOffset === other.startOffset &&
		one.endContainer === other.endContainer &&
		one.endOffset === other.endOffset
	);
}
