import { button, element } from "./dom.js";

/** How long a deleted remark can be put back. The background script keeps it a little longer. */
const OFFERED = 8000;

/** Offers to put back the remark that was deleted last. `leave` takes the focus when the offer ends under it. */
export function createUndo(restore: (id: string) => void, leave: () => void) {
	let deleted: string | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const undoButton = button({}, () => undo(), "Undo");
	undoButton.setAttribute("aria-keyshortcuts", "Meta+Z");
	const box = element("div", { className: "undo", hidden: true }, "Remark deleted.", undoButton);

	function stop() {
		clearTimeout(timer);
		deleted = undefined;
		box.hidden = true;
	}

	function undo(): boolean {
		if (deleted === undefined) {
			return false;
		}
		const id = deleted;
		stop();
		restore(id);
		return true;
	}

	return {
		element: box,
		offer(id: string) {
			stop();
			deleted = id;
			box.hidden = false;
			timer = setTimeout(() => {
				const isFocused = undoButton.matches(":focus");
				stop();
				if (isFocused) {
					leave();
				}
			}, OFFERED);
		},
		stop,
		/** Puts the remark back, and says whether there was one. */
		undo,
	};
}
