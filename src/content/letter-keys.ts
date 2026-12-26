import { isElement } from "./dom.js";

/** Whether a key typed on an element is text for it, so a letter isn't a shortcut there. */
export function takesText(target: Element | null): boolean {
	if (!target || target === document.documentElement) {
		return false;
	}
	if (
		target.matches("input, textarea, select") ||
		(isElement(target) && target.isContentEditable)
	) {
		return true;
	}
	// A field inside a component that's closed to scripts looks like a key on the component.
	return target !== document.body && !target.shadowRoot && isComponent(target);
}

/** Whether an element can hold the focus only for something inside it that can't be seen. */
const isComponent = (target: Element) =>
	target.localName.includes("-") ||
	(isElement(target) && target.tabIndex < 0 && !target.hasAttribute("tabindex"));
