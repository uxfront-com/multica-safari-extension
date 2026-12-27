import type { Label } from "../shared/messages.js";
import { button, element, refill } from "./dom.js";
import { alert, quiet } from "./paragraphs.js";

/** What's known of a workspace's labels. */
type Known = "loading" | { problem: string } | { labels: Array<Label> };

interface Actions {
	/** Takes a change to what's chosen. */
	changed: () => void;
	/** Reads the workspace's labels again. */
	readAgain: () => void;
}

/** Chooses the labels of the next review from its workspace's own. */
export function createLabelList({ changed, readAgain }: Actions) {
	const options = new Map<string, ReturnType<typeof createOption>>();
	const list = element("div", { className: "label-options" });
	const box = element("div", { ariaLabel: "Labels", className: "labels-field", role: "group" });
	const caption = element(
		"p",
		{ className: "caption" },
		"Labels",
		element("small", {}, "For every issue of this review"),
	);
	const again = button({}, readAgain, "Try again");
	let known: Known = "loading";
	let chosen: Array<Label> = [];

	function render() {
		const labels = typeof known === "object" && "labels" in known ? known.labels : undefined;
		// One that's chosen stays in the list when it's gone, or when the list can't be read.
		const kept = chosen.filter(({ id }) => !labels?.some((label) => label.id === id));
		const shown = [...(labels ?? []), ...kept];
		for (const id of options.keys()) {
			if (!shown.some((label) => label.id === id)) {
				options.delete(id);
			}
		}
		const items = shown.map((label) => {
			const option = options.get(label.id) ?? createOption((isOn) => choose(label.id, isOn));
			options.set(label.id, option);
			option.update(label, {
				isChosen: chosen.some(({ id }) => id === label.id),
				isGone: labels !== undefined && kept.includes(label),
			});
			return option.element;
		});
		refill(list, ...items);
		refill(box, caption, ...(items.length > 0 ? [list] : []), ...message());
	}

	function message(): Array<HTMLElement> {
		if (known === "loading") {
			return [quiet("Loading its labels…")];
		}
		if ("problem" in known) {
			return [alert(`The labels can't be read. ${known.problem}`), again];
		}
		return known.labels.length === 0 && chosen.length === 0
			? [quiet("This workspace has no labels.")]
			: [];
	}

	function choose(id: string, isOn: boolean) {
		const labels = typeof known === "object" && "labels" in known ? known.labels : [];
		const label = labels.find((each) => each.id === id);
		chosen = chosen.filter((each) => each.id !== id);
		if (isOn && label) {
			chosen = [...chosen, label];
		}
		render();
		changed();
	}

	render();
	return {
		chosen: () => chosen,
		element: box,
		setChosen(labels: Array<Label>) {
			chosen = labels;
			render();
		},
		setKnown(next: Known) {
			known = next;
			render();
		},
	};
}

function createOption(choose: (isOn: boolean) => void) {
	const box = element("input", { tabIndex: 0, type: "checkbox" });
	box.addEventListener("change", () => choose(box.checked));
	const name = element("span", { className: "label-name" });
	const swatch = createSwatch();
	const gone = element("small", { hidden: true }, "no longer in Multica");
	return {
		element: element("label", { className: "label-option" }, box, swatch.element, name, gone),
		update(label: Label, { isChosen, isGone }: { isChosen: boolean; isGone: boolean }) {
			box.checked = isChosen;
			name.textContent = label.name;
			swatch.setColor(label.color);
			gone.hidden = !isGone;
		},
	};
}

function createSwatch() {
	const swatch = element("span", { ariaHidden: "true", className: "swatch" });
	return {
		element: swatch,
		/** Multica gives the color, so anything that isn't one leaves the swatch empty. */
		setColor(color: string) {
			swatch.style.backgroundColor = /^#[\da-f]{6}$/i.test(color) ? color : "";
		},
	};
}

/** A label's color and its whole name. */
export function labelChip({ color, name }: Label): HTMLElement {
	const swatch = createSwatch();
	swatch.setColor(color);
	return element("span", { className: "chip" }, swatch.element, element("span", {}, name));
}
