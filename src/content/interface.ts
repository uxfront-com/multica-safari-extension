import type { Area, Remark, Requests, RequestType, SiteView } from "../shared/messages.js";
import { reasonOf } from "./ask.js";
import type { Ask } from "./ask.js";
import { createComposer } from "./composer.js";
import type { Composer } from "./composer.js";
import { button, element } from "./dom.js";
import { clamp, createAreaDrawing, placeBox } from "./draw-area.js";
import { readEnvironment } from "./environment.js";
import { createNotices } from "./notices.js";
import { quoteOf } from "./quote.js";
import { createSendPanel } from "./send-panel.js";
import { createSidebar, screenshot } from "./sidebar.js";
import { STYLES } from "./styles.js";
import { createTextMarks } from "./text-marks.js";
import { createToolbar } from "./toolbar.js";
import type { Sheet } from "./toolbar.js";

/** How often the page is checked for a new address or changed text. No event tells of every such change. */
const CHECK_EVERY = 500;
/** The space between what a comment is about and the box beside it. */
const GAP = 8;
/** The room the toolbar takes at the bottom. */
const TOOLBAR_ROOM = 76;

/** Events that would reach the page's own listeners, like one that closes a menu on any click. */
const POINTER_EVENTS = ["click", "mousedown", "mouseup", "pointerdown", "pointerup"];
/** Events the interface keeps from the page before any listener below the window gets them. */
const KEPT_EVENTS = [
	"beforeinput",
	"compositionend",
	"compositionstart",
	"compositionupdate",
	"copy",
	"cut",
	"focusin",
	"focusout",
	"input",
	"keypress",
	"keyup",
	"paste",
];

/** What a person asks for. Each one takes the notices away, since they're about what came before. */
const ACTIONS = new Set<RequestType>([
	"addRemark",
	"deleteRemark",
	"editRemark",
	"restoreRemark",
	"retry",
	"send",
	"startOver",
	"turnOff",
]);

/** The notice that the site's remarks can't be read, which goes once they can. */
const UNREAD_REVIEW = "review";
/** The notice that an earlier version's remarks couldn't be moved. */
const UNMOVED = "unmoved";
/** The notice of how a send ended while its panel was closed. */
const ENDED_SEND = "send";
/** The notice about the last thing that went wrong. */
const PROBLEM = "problem";

/** What an open comment is about. */
interface Draft {
	composer: Composer;
	/** Where it is on screen now. */
	where: () => DOMRect;
	area?: Area;
}

interface Interface {
	/** Opens a comment on the selected text. */
	commentOnThis: () => void;
	/** Removes every trace of the interface. */
	remove: () => void;
}

/** Adds the interface to the page. */
export function showInterface(request: Ask): Interface {
	const host = document.createElement("multica-review");
	const root = host.attachShadow({ mode: "closed" });
	// A constructed style sheet, since a page's content security policy can block a style element.
	const styles = new CSSStyleSheet();
	styles.replaceSync(STYLES);
	root.adoptedStyleSheets = [styles];

	const ending = new AbortController();
	const { signal } = ending;
	const textMarks = createTextMarks();
	let view: SiteView = { address: "", remarks: [], send: { phase: "idle" }, titles: {} };
	let openSheet: Sheet | undefined;
	let draft: Draft | undefined;
	let drawing: ReturnType<typeof createAreaDrawing> | undefined;
	let selected: Range | undefined;
	let current: string | undefined;
	let href = location.href;
	let textChanged = false;
	let pointerIsDown = false;
	let isCapturing = false;

	const areaMarks = element("div", { className: "area-marks" });
	const status = element("p", { className: "unseen", role: "status" });
	const notices = createNotices();
	const commentButton = button(
		{ className: "comment-button", hidden: true },
		commentOnText,
		"Comment ",
		element("span", { className: "shortcut" }, "⌥C"),
	);
	commentButton.setAttribute("aria-keyshortcuts", "Alt+C");
	const toolbar = createToolbar({
		drawArea: startDrawing,
		toggle: (sheet) => (openSheet === sheet ? closeSheet() : showSheet(sheet)),
		turnOff: () => {
			ask("turnOff", {}).catch(fail);
		},
	});
	const sidebar = createSidebar({
		ask,
		changed,
		failed: fail,
		isOnPage: (remark) => remark.kind !== "text" || textMarks.rangeOf(remark.id) !== undefined,
		select,
	});
	const sendPanel = createSendPanel({
		announce,
		ask,
		changed,
		endedUnseen: (text) => notices.show(ENDED_SEND, text),
		hasUnsaved: () => draft?.composer.isChanged() === true || sidebar.hasUnsaved(),
	});
	const sheets = { remarks: sidebar.element, send: sendPanel.element };
	const layer = element(
		"div",
		{ className: "layer" },
		areaMarks,
		sidebar.element,
		sendPanel.element,
		notices.element,
		toolbar.element,
		commentButton,
		status,
	);
	root.append(layer);

	function announce(text: string) {
		status.textContent = text;
	}

	function ask<T extends RequestType>(type: T, input: Requests[T]["input"]) {
		if (ACTIONS.has(type)) {
			notices.clearAll();
		}
		return request(type, input);
	}

	function fail(error: unknown) {
		notices.show(PROBLEM, reasonOf(error));
	}

	const onThisPage = (remark: Remark) => remark.address === view.address;

	function setView(next: SiteView) {
		let lostComment = false;
		if (view.address !== "" && next.address !== view.address) {
			// The page moved on without a reload, so what was being written has lost its subject.
			lostComment = draft?.composer.isChanged() === true || sidebar.hasUnsaved();
			closeDraft();
			stopDrawing();
			current = undefined;
			notices.clear(PROBLEM);
		}
		view = next;
		textMarks.update(view.remarks.filter(onThisPage));
		showMarks();
		toolbar.update(view, openSheet);
		sidebar.update(view);
		sendPanel.update(view);
		if (lostComment) {
			fail("The page changed, so the comment you were writing was closed.");
		}
	}

	/** Takes the answer to a change, unless it's about a page the person has left. */
	function changed(next: SiteView) {
		if (next.address === view.address) {
			setView(next);
		} else {
			refresh();
		}
	}

	function refresh() {
		ask("review", {}).then(
			(next) => {
				notices.clear(UNREAD_REVIEW);
				if (next.moveProblem !== undefined) {
					notices.show(UNMOVED, next.moveProblem);
				}
				setView(next);
			},
			(error: unknown) => notices.show(UNREAD_REVIEW, reasonOf(error)),
		);
	}

	function showMarks() {
		areaMarks.replaceChildren();
		for (const [index, remark] of view.remarks.entries()) {
			if (remark.kind === "area" && onThisPage(remark)) {
				addAreaMark(remark.area, String(index + 1), remark.id === current);
			}
		}
		if (draft?.area) {
			addAreaMark(draft.area, "", true);
		}
		textMarks.setCurrent(
			draft && !draft.area ? selected : current ? textMarks.rangeOf(current) : undefined,
		);
		followScroll();
	}

	function addAreaMark(area: Area, number: string, isCurrent: boolean) {
		const mark = element("div", { className: isCurrent ? "crop current" : "crop" });
		if (number !== "") {
			mark.append(element("span", { className: "number" }, number));
		}
		placeBox(mark, area);
		areaMarks.append(mark);
	}

	function followScroll() {
		areaMarks.style.transform = `translate(${-scrollX}px, ${-scrollY}px)`;
		if (draft) {
			placeBeside(draft.composer.element, draft.where());
		}
		if (!commentButton.hidden && selected) {
			placeBeside(commentButton, endOf(selected));
		}
	}

	function showSheet(sheet: Sheet) {
		closeSheet();
		openSheet = sheet;
		sheets[sheet].hidden = false;
		if (sheet === "send") {
			notices.clear(ENDED_SEND);
			sendPanel.open();
		}
		sidebar.update(view);
		toolbar.update(view, openSheet);
		sheets[sheet].focus();
	}

	function closeSheet() {
		if (!openSheet) {
			return;
		}
		const opener = toolbar.sheetButton(openSheet);
		sheets[openSheet].hidden = true;
		openSheet = undefined;
		current = undefined;
		showMarks();
		toolbar.update(view, openSheet);
		opener.focus();
	}

	/** Scrolls to a remark's mark, and makes it stand out. */
	function select(remark: Remark) {
		current = remark.id;
		if (remark.kind === "area") {
			const { height, width, x, y } = remark.area;
			scrollTo({
				behavior: "instant",
				left: x + width / 2 - innerWidth / 2,
				top: y + height / 2 - innerHeight / 2,
			});
		} else if (remark.kind === "text") {
			const range = textMarks.rangeOf(remark.id);
			range?.startContainer.parentElement?.scrollIntoView({ behavior: "instant", block: "center" });
			const { left, top } = range?.getBoundingClientRect() ?? new DOMRect();
			// Its paragraph can be larger than the screen.
			scrollBy({
				behavior: "instant",
				left: left < 0 || left > innerWidth ? left - innerWidth / 2 : 0,
				top: top < 0 || top > innerHeight - TOOLBAR_ROOM ? top - innerHeight / 2 : 0,
			});
		}
		showMarks();
	}

	function openDraft(next: Draft) {
		draft = next;
		layer.append(draft.composer.element);
		commentButton.hidden = true;
		showMarks();
		draft.composer.focus();
		sendPanel.update(view);
	}

	function closeDraft() {
		if (!draft) {
			return;
		}
		draft.composer.element.remove();
		draft = undefined;
		selected = undefined;
		showMarks();
		sendPanel.update(view);
	}

	function cancelDraft() {
		closeDraft();
		toolbar.areaButton.focus();
	}

	function commentOnText() {
		const range = selected;
		const quote = range && quoteOf(range);
		if (!quote || draft) {
			return;
		}
		const environment = readEnvironment();
		openDraft({
			composer: createComposer({
				cancel: cancelDraft,
				typed: () => sendPanel.update(view),
				label: "Comment on the selected text",
				save: (comment) => saveDraft({ comment, environment, subject: { ...quote, kind: "text" } }),
				subject: element("blockquote", {}, quote.quote),
			}),
			where: () => endOf(range),
		});
	}

	async function saveDraft(remark: Omit<Requests["addRemark"]["input"], "title">) {
		const saved = draft;
		const next = await ask("addRemark", { ...remark, title: document.title });
		if (draft !== saved) {
			// The page moved on during the save, and a comment on the new page may be open.
			changed(next);
			return;
		}
		closeDraft();
		changed(next);
		announce(`Saved as remark ${next.remarks.length}`);
		toolbar.sheetButton("remarks").focus();
	}

	function startDrawing() {
		if (draft?.composer.isChanged()) {
			draft.composer.focus();
			return;
		}
		closeDraft();
		commentButton.hidden = true;
		notices.clearAll();
		drawing = createAreaDrawing({
			announce,
			draw: (area) => void commentOnArea(area),
		});
		layer.classList.add("is-drawing");
		layer.append(drawing.element);
		drawing.element.focus();
	}

	function stopDrawing() {
		drawing?.element.remove();
		drawing = undefined;
		layer.classList.remove("is-drawing");
	}

	async function commentOnArea(area: Area) {
		stopDrawing();
		const onPage = { ...area, x: area.x + scrollX, y: area.y + scrollY };
		const { address } = view;
		const environment = readEnvironment();
		let pngBase64: string;
		try {
			pngBase64 = await capture(area);
		} catch (error) {
			fail(error);
			toolbar.areaButton.focus();
			return;
		}
		if (signal.aborted || view.address !== address) {
			return;
		}
		openDraft({
			area: onPage,
			composer: createComposer({
				cancel: cancelDraft,
				typed: () => sendPanel.update(view),
				label: "Comment on the area",
				save: (comment) =>
					saveDraft({
						comment,
						environment,
						pngBase64,
						subject: { area: onPage, kind: "area" },
					}),
				subject: screenshot(async () => pngBase64, fail),
			}),
			where: () => new DOMRect(onPage.x - scrollX, onPage.y - scrollY, area.width, area.height),
		});
	}

	/** Captures the page without the interface or its marks. */
	async function capture(area: Area): Promise<string> {
		isCapturing = true;
		layer.classList.add("is-hidden");
		textMarks.hide();
		try {
			// The first frame starts before the page is painted without them, and the second one after.
			await nextFrame();
			await nextFrame();
			return await ask("capture", { area, viewportWidth: innerWidth });
		} finally {
			if (!signal.aborted) {
				textMarks.show();
			}
			layer.classList.remove("is-hidden");
			isCapturing = false;
		}
	}

	/** Offers a comment on the page's selected text, once the selection is made. */
	function offerComment() {
		if (draft || drawing || pointerIsDown) {
			return;
		}
		const selection = getSelection();
		const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
		selected = range && range.toString().trim() !== "" ? range.cloneRange() : undefined;
		commentButton.hidden = !selected;
		followScroll();
	}

	/** Comments on the text that's selected, for the item in the menu of a right-click. */
	function commentOnThis() {
		if (isCapturing) {
			return;
		}
		if (draft?.composer.isChanged()) {
			draft.composer.focus();
			return;
		}
		closeDraft();
		stopDrawing();
		// The menu takes the pointer, so the page may never hear that the button went up.
		pointerIsDown = false;
		offerComment();
		commentOnText();
		if (!draft) {
			fail(new Error("Select the text you want to comment on, or use “Comment on an area”."));
		}
	}

	function onKeyDown(event: KeyboardEvent) {
		if (!event.isTrusted) {
			return;
		}
		if (isCapturing) {
			// The comment isn't open yet, and a space typed too soon would scroll the page under the area.
			event.stopImmediatePropagation();
			event.preventDefault();
			return;
		}
		const isOurs = event.target === host;
		if (isOurs) {
			event.stopImmediatePropagation();
		}
		if (!event.isComposing && (drawing || isOurs || isCommentShortcut(event)) && handleKey(event)) {
			event.stopImmediatePropagation();
			event.preventDefault();
		}
	}

	const isCommentShortcut = ({ altKey, code, ctrlKey, metaKey, shiftKey }: KeyboardEvent) =>
		code === "KeyC" && altKey && !ctrlKey && !metaKey && !shiftKey && !commentButton.hidden;

	function focusedComposer(): Composer | undefined {
		const focused = root.activeElement;
		return draft?.composer.element.contains(focused) ? draft.composer : sidebar.editorAt(focused);
	}

	/** Does what a key means in the interface, and says whether it meant anything. */
	function handleKey(event: KeyboardEvent): boolean {
		if (drawing) {
			if (event.key === "Escape") {
				stopDrawing();
				toolbar.areaButton.focus();
				return true;
			}
			return drawing.key(event);
		}
		if (isCommentShortcut(event)) {
			commentOnText();
			return true;
		}
		const composer = focusedComposer();
		if (event.key === "Escape") {
			if (composer) {
				composer.cancel();
			} else {
				closeSheet();
			}
			return true;
		}
		if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && composer) {
			void composer.submit();
			return true;
		}
		return toolbar.key(event.key);
	}

	const captured = { capture: true, signal };
	addEventListener("keydown", onKeyDown, captured);
	for (const type of KEPT_EVENTS) {
		addEventListener(
			type,
			(event) => {
				if (event.target === host) {
					event.stopImmediatePropagation();
					if (type === "input") {
						focusedComposer()?.typed();
					}
				}
			},
			captured,
		);
	}
	for (const type of POINTER_EVENTS) {
		host.addEventListener(type, (event) => event.stopPropagation());
	}
	addEventListener(
		"pointerdown",
		(event) => {
			pointerIsDown = event.target !== host;
		},
		captured,
	);
	for (const type of ["pointerup", "pointercancel"]) {
		addEventListener(
			type,
			() => {
				if (pointerIsDown) {
					pointerIsDown = false;
					// The browser settles the selection after this event.
					setTimeout(offerComment);
				}
			},
			captured,
		);
	}
	document.addEventListener("selectionchange", offerComment, { signal });
	addEventListener("scroll", followScroll, { ...captured, passive: true });
	addEventListener("resize", followScroll, { signal });
	document.addEventListener(
		"visibilitychange",
		() => {
			// Another tab with the same page may have changed its remarks.
			if (document.visibilityState === "visible") {
				refresh();
			}
		},
		{ signal },
	);

	const observer = new MutationObserver(() => {
		textChanged = true;
	});
	observer.observe(document.documentElement, {
		characterData: true,
		childList: true,
		subtree: true,
	});

	const check = setInterval(() => {
		if (!host.isConnected) {
			// The page replaced everything it holds.
			document.documentElement.append(host);
		}
		if (location.href !== href) {
			href = location.href;
			refresh();
		} else if (view.send.phase === "sending" && !sendPanel.isSending()) {
			// The send was started before a reload, or in another tab.
			refresh();
		} else if (
			textChanged &&
			view.remarks.some((remark) => remark.kind === "text" && onThisPage(remark))
		) {
			textMarks.update(view.remarks.filter(onThisPage));
			showMarks();
			sidebar.update(view);
		}
		textChanged = false;
	}, CHECK_EVERY);

	document.documentElement.append(host);
	toolbar.update(view, openSheet);
	refresh();
	return {
		commentOnThis,
		remove() {
			ending.abort();
			observer.disconnect();
			clearInterval(check);
			textMarks.remove();
			host.remove();
		},
	};
}

function nextFrame(): Promise<void> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => resolve());
	});
}

/** The last line of a range, since a selection's own box spans all its lines. */
function endOf(range: Range): DOMRect {
	const lines = [...range.getClientRects()].filter(({ width }) => width > 0);
	return lines.at(-1) ?? range.getBoundingClientRect();
}

/** Puts a box under a rectangle, or over it when there's no room, and always on screen. */
function placeBeside(box: HTMLElement, { bottom, left, top, width }: DOMRect): void {
	const { offsetHeight, offsetWidth } = box;
	const limit = innerHeight - TOOLBAR_ROOM - offsetHeight;
	const above = top - GAP - offsetHeight;
	const below = bottom + GAP;
	const isWide = box.classList.contains("composer");
	const x = isWide ? left : left + width - offsetWidth / 2;
	box.style.left = `${Math.max(GAP, clamp(x, innerWidth - offsetWidth - GAP))}px`;
	box.style.top = `${Math.max(GAP, clamp(below > limit && above >= GAP ? above : below, limit))}px`;
}
