import { element } from "./dom.js";

/** The problems told over the page, one for each thing they're about, so one can't hide another. */
export function createNotices() {
	const texts = new Map<string, string>();
	const box = element("div", { className: "notice", hidden: true, role: "alert" });

	function render() {
		box.replaceChildren(...[...texts.values()].map((text) => element("p", {}, text)));
		box.hidden = texts.size === 0;
	}

	return {
		element: box,
		show(about: string, text: string) {
			// Shown again, the same notice would be read out again.
			if (texts.get(about) !== text) {
				texts.set(about, text);
				render();
			}
		},
		/** Takes away the notice about one thing. */
		clear(about: string) {
			if (texts.delete(about)) {
				render();
			}
		},
		clearAll() {
			texts.clear();
			render();
		},
	};
}
