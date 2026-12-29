import type { ElementSubject } from "../shared/messages.js";
import { isElement } from "./dom.js";

/** The longest text of an element that's kept. */
const LONGEST_TEXT = 200;
/** How many classes name an element in its selector. More would only make it longer. */
const MOST_CLASSES = 3;

/** The roles that elements have without saying so, for the ones people comment on. */
const ROLES = new Map([
	["article", "article"],
	["aside", "complementary"],
	["button", "button"],
	["dialog", "dialog"],
	["footer", "contentinfo"],
	["form", "form"],
	["h1", "heading"],
	["h2", "heading"],
	["h3", "heading"],
	["h4", "heading"],
	["h5", "heading"],
	["h6", "heading"],
	["header", "banner"],
	["img", "img"],
	["li", "listitem"],
	["main", "main"],
	["nav", "navigation"],
	["ol", "list"],
	["p", "paragraph"],
	["select", "combobox"],
	["summary", "button"],
	["table", "table"],
	["td", "cell"],
	["textarea", "textbox"],
	["th", "columnheader"],
	["ul", "list"],
]);

const INPUT_ROLES = new Map([
	["button", "button"],
	["checkbox", "checkbox"],
	["image", "button"],
	["number", "spinbutton"],
	["radio", "radio"],
	["range", "slider"],
	["reset", "button"],
	["search", "searchbox"],
	["submit", "button"],
]);

/** The inputs whose value is a label the page wrote, and not something a person typed. */
const BUTTON_INPUTS = new Set(["button", "reset", "submit"]);

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const isInput = (element: Element): element is HTMLInputElement =>
	isElement(element) && element.localName === "input";

const isField = (element: Element): element is Field =>
	isElement(element) && /^(input|select|textarea)$/.test(element.localName);

export function describeElement(element: Element): ElementSubject {
	return {
		kind: "element",
		role: roleOf(element),
		selector: selectorOf(element),
		text: textOf(element),
	};
}

/** What a person would call an element, like `button “Buy”`. */
export function nameOf({ role, selector, text }: ElementSubject): string {
	return [role, text && `“${text}”`].filter((part) => part !== "").join(" ") || selector;
}

/** Finds an element again on the page as it is now. */
export const findElement = (subject: ElementSubject): Element | undefined =>
	findElements([subject])[0];

/**
 * Finds each element again on the page as it is now, in the order they're given. A selector alone can point at
 * another element once a list changed, so an element that also has the role and the text goes first.
 */
export function findElements(subjects: ReadonlyArray<ElementSubject>): Array<Element | undefined> {
	const readText = createTextReader();
	const looks = subjects.map(({ role, selector, text }) => {
		const selected = select(selector).at(0);
		const fallback = selected && roleOf(selected) === role ? selected : undefined;
		const isSure = fallback !== undefined && readText(fallback) === text;
		return { alike: new Array<Element>(), fallback, isSure, role, start: startOf(text), text };
	});
	const wanted = looks.filter(({ isSure, text }) => !isSure && text !== "");
	// One walk for all of them, since a page can have thousands of elements.
	for (const element of wanted.length > 0 ? document.body.querySelectorAll("*") : []) {
		const role = roleOf(element);
		const sameRole = wanted.filter((look) => look.role === role);
		if (sameRole.length === 0) {
			continue;
		}
		// Reading what's visible is slow, so this leaves out most of the page first.
		const content = withoutSpace(labelOf(element) ?? element.textContent);
		for (const { alike, start, text } of sameRole) {
			if (content.includes(start) && readText(element) === text) {
				alike.push(element);
			}
		}
	}
	return looks.map(({ alike, fallback, isSure }) =>
		isSure ? fallback : (outermost(alike) ?? fallback),
	);
}

/** Reads each element's text once at most, since that lays the page out. */
function createTextReader(): (element: Element) => string {
	const texts = new Map<Element, string>();
	return (element) => {
		const text = texts.get(element) ?? textOf(element);
		texts.set(element, text);
		return text;
	};
}

/** The one that holds all the others. Several apart can't be told from each other, so they give none. */
function outermost(alike: ReadonlyArray<Element>): Element | undefined {
	const [first] = alike;
	return first && alike.every((element) => first.contains(element)) ? first : undefined;
}

/** The start of a text, without the white space that can differ in the page's own HTML. */
const startOf = (text: string) => withoutSpace(text).slice(0, LONGEST_TEXT / 4);

const withoutSpace = (text: string) => text.replaceAll(/\s+/g, "");

function select(selector: string): Array<Element> {
	try {
		return [...document.querySelectorAll(selector)];
	} catch {
		// A selector is kept in storage, and another version of WebKit may not read it.
		return [];
	}
}

function roleOf(element: Element): string {
	const [given] = (element.getAttribute("role") ?? "").trim().split(/\s+/);
	if (given) {
		return given;
	}
	if (isInput(element)) {
		return INPUT_ROLES.get(element.type) ?? "textbox";
	}
	if (element.localName === "a") {
		return element.hasAttribute("href") ? "link" : "";
	}
	return ROLES.get(element.localName) ?? "";
}

/** A text the page gives an element beside its content. What a person typed in a field is never read. */
function labelOf(element: Element): string | undefined {
	const label = element.getAttribute("aria-label") ?? element.getAttribute("alt");
	if (label !== null) {
		return label;
	}
	if (isInput(element) && BUTTON_INPUTS.has(element.type)) {
		return element.value;
	}
	if (isField(element)) {
		return element.labels?.[0]?.textContent ?? element.getAttribute("placeholder") ?? "";
	}
	return undefined;
}

function textOf(element: Element): string {
	const visible = isElement(element) ? element.innerText : element.textContent;
	const text = (labelOf(element) ?? visible).replaceAll(/\s+/g, " ").trim();
	// Cut between characters, since half of one can't be sent.
	return Array.from(text).slice(0, LONGEST_TEXT).join("");
}

/** The shortest path up from an element that only it matches, from an ancestor with an id if there's one. */
function selectorOf(element: Element): string {
	const path: Array<string> = [];
	for (let at: Element | null = element; at; at = at.parentElement) {
		const id = at.id === "" ? undefined : `#${CSS.escape(at.id)}`;
		const isNamed = id !== undefined && select(id).length === 1;
		path.unshift(isNamed ? id : stepOf(at));
		if (isNamed || select(path.join(" > ")).length === 1) {
			break;
		}
	}
	return path.join(" > ");
}

/** An element among its siblings. */
function stepOf(element: Element): string {
	const classes = [...element.classList].slice(0, MOST_CLASSES);
	const step = [CSS.escape(element.localName), ...classes.map((name) => CSS.escape(name))].join(
		".",
	);
	const siblings = [...(element.parentElement?.children ?? [])];
	if (siblings.filter((sibling) => sibling.matches(step)).length < 2) {
		return step;
	}
	const alike = siblings.filter(({ localName }) => localName === element.localName);
	return `${step}:nth-of-type(${alike.indexOf(element) + 1})`;
}
