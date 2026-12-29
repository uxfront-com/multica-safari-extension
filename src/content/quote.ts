import type { TextSubject } from "../shared/messages.js";

export type Quote = Omit<TextSubject, "kind">;

interface Piece {
	node: Text;
	/** Where the node's text starts in the page's text. */
	start: number;
	/** Whether a line break comes between the piece before and this one. */
	startsLine: boolean;
}

/** The page's visible text without its white space, which changes with the layout and not the meaning. */
export interface PageText {
	text: string;
	pieces: Array<Piece>;
}

/** How much text on either side of a quote is kept, to tell it from the same words elsewhere. */
const CONTEXT = 64;

export const isText = (node: Node): node is Text => node.nodeType === Node.TEXT_NODE;

const withoutSpace = (text: string) => text.replaceAll(/\s+/g, "");

export function readPage(): PageText {
	const walker = document.createTreeWalker(
		document.documentElement,
		NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
	);
	const range = document.createRange();
	const pieces: Array<Piece> = [];
	const texts: Array<string> = [];
	let length = 0;
	let startsLine = false;
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (!isText(node)) {
			startsLine ||= node.nodeName.toLowerCase() === "br";
			continue;
		}
		const text = visibleText(node, range);
		if (text === "") {
			continue;
		}
		pieces.push({ node, start: length, startsLine });
		texts.push(text);
		length += text.length;
		startsLine = false;
	}
	return { pieces, text: texts.join("") };
}

/** What a node shows, without its white space. It moves the range it's given, since making many is slow. */
function visibleText(node: Text, range: Range): string {
	const text = withoutSpace(node.data);
	if (text === "") {
		return "";
	}
	range.selectNodeContents(node);
	// Scripts, styles and hidden text have no boxes.
	return range.getClientRects().length === 0 ? "" : text;
}

/** Whether the text on both sides of a range is what surrounded its quote. It reads no more of the page than that. */
export function hasSurroundings(
	{ endContainer, endOffset, startContainer, startOffset }: Range,
	{ after, before }: Quote,
): boolean {
	if (!isText(startContainer) || !isText(endContainer)) {
		return false;
	}
	const range = document.createRange();
	let left = withoutSpace(startContainer.data.slice(0, startOffset));
	let node = nodeBefore(startContainer);
	for (; node && left.length < before.length; node = nodeBefore(node)) {
		left = (isText(node) ? visibleText(node, range) : "") + left;
	}
	let right = withoutSpace(endContainer.data.slice(endOffset));
	node = nodeAfter(endContainer);
	for (; node && right.length < after.length; node = nodeAfter(node)) {
		right += isText(node) ? visibleText(node, range) : "";
	}
	return left.endsWith(before) && right.startsWith(after);
}

/** The node that comes just before another in the page's order. What holds the node comes after what's in it. */
function nodeBefore(node: Node): Node | null {
	let before = node.previousSibling;
	while (before?.lastChild) {
		before = before.lastChild;
	}
	return before ?? node.parentNode;
}

/** The node that comes just after another in the page's order. */
function nodeAfter(node: Node): Node | null {
	if (node.firstChild) {
		return node.firstChild;
	}
	let at: Node | null = node;
	while (at && !at.nextSibling) {
		at = at.parentNode;
	}
	return at?.nextSibling ?? null;
}

/** The visible text in a range, with what surrounds it, or `undefined` when it holds none. */
export function quoteOf(range: Range): Quote | undefined {
	const { pieces, text } = readPage();
	let quote = "";
	let start: number | undefined;
	let block: Element | null = null;
	for (const { node, start: pieceStart, startsLine } of pieces.slice(firstIn(pieces, range))) {
		if (range.comparePoint(node, 0) > 0) {
			break;
		}
		const from = node === range.startContainer ? range.startOffset : 0;
		const to = node === range.endContainer ? range.endOffset : node.data.length;
		const part = node.data.slice(from, to);
		if (withoutSpace(part) === "") {
			quote += part;
			continue;
		}
		start ??= pieceStart + withoutSpace(node.data.slice(0, from)).length;
		const itsBlock = blockOf(node);
		if (quote !== "" && (startsLine || itsBlock !== block)) {
			quote += "\n";
		}
		block = itsBlock;
		quote += part.replaceAll(/\s+/g, " ");
	}
	if (start === undefined) {
		return undefined;
	}
	const end = start + withoutSpace(quote).length;
	return {
		after: text.slice(end, end + CONTEXT),
		before: text.slice(Math.max(0, start - CONTEXT), start),
		quote: quote.replaceAll(/[^\S\n]*\n\s*/g, "\n").trim(),
	};
}

/** The first piece that doesn't end before a range. It halves the search, since comparing is slow on a long page. */
function firstIn(pieces: Array<Piece>, range: Range): number {
	let low = 0;
	let high = pieces.length;
	while (low < high) {
		const middle = Math.floor((low + high) / 2);
		const node = pieces[middle]?.node;
		if (node && range.comparePoint(node, node.data.length) < 0) {
			low = middle + 1;
		} else {
			high = middle;
		}
	}
	return low;
}

/** Finds a quote on the page. When its words appear more than once, their surroundings decide. */
export function findQuote({ pieces, text }: PageText, quote: Quote): Range | undefined {
	const words = withoutSpace(quote.quote);
	let best: { at: number; score: number } | undefined;
	for (let at = text.indexOf(words); at !== -1; at = text.indexOf(words, at + 1)) {
		const end = at + words.length;
		const score =
			sharedStart(quote.after, text.slice(end, end + CONTEXT)) +
			sharedEnd(quote.before, text.slice(Math.max(0, at - CONTEXT), at));
		if (!best || score > best.score) {
			best = { at, score };
		}
	}
	const first = best && positionOf(pieces, best.at);
	const last = best && positionOf(pieces, best.at + words.length - 1);
	if (!first || !last) {
		return undefined;
	}
	const range = document.createRange();
	range.setStart(first.node, first.offset);
	range.setEnd(last.node, last.offset + 1);
	return range;
}

/** The node and offset of one character of the page's text. */
function positionOf(pieces: Array<Piece>, at: number) {
	const piece = pieces.filter(({ start }) => start <= at).at(-1);
	if (!piece) {
		return undefined;
	}
	let left = at - piece.start;
	for (let offset = 0; offset < piece.node.data.length; offset += 1) {
		if (/\S/.test(piece.node.data.charAt(offset))) {
			if (left === 0) {
				return { node: piece.node, offset };
			}
			left -= 1;
		}
	}
	return undefined;
}

function blockOf(node: Text): Element | null {
	let parent = node.parentElement;
	while (parent && /^(inline|contents)/.test(getComputedStyle(parent).display)) {
		parent = parent.parentElement;
	}
	return parent;
}

/** How many characters two texts share from their start. */
function sharedStart(one: string, other: string): number {
	let length = 0;
	while (length < one.length && one[length] === other[length]) {
		length += 1;
	}
	return length;
}

/** How many characters two texts share up to their end. */
function sharedEnd(one: string, other: string): number {
	let length = 0;
	while (length < one.length && one.at(-1 - length) === other.at(-1 - length)) {
		length += 1;
	}
	return length;
}
