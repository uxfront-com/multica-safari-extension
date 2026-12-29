import type {
	Area,
	Remark,
	Requests,
	RequestType,
	Settings,
	SiteView,
} from "../shared/messages.js";
import { reasonOf } from "./ask.js";
import type { Ask } from "./ask.js";
import { placeAside, placeUnder } from "./beside.js";
import { createCommentMode, pageElementAt, placeBox } from "./comment-mode.js";
import type { CommentMode } from "./comment-mode.js";
import { createComments } from "./comments.js";
import type { OpenComment, Taken } from "./comments.js";
import { button, element } from "./dom.js";
import { describeElement } from "./element.js";
import { takesText } from "./letter-keys.js";
import { createNotices } from "./notices.js";
import { createPanel } from "./panel.js";
import { createPictureView } from "./picture.js";
import { createPins, findPlace } from "./pins.js";
import {
	boxOf,
	bringIntoView,
	bringToMiddle,
	endOf,
	isEmpty,
	isGone,
	pictureArea,
} from "./place.js";
import type { Place } from "./place.js";
import { quoteOf } from "./quote.js";
import { clickedBefore, focusedElement, noteRightClick, selectedText } from "./right-click.js";
import type { Clicked } from "./right-click.js";
import { createSendPanel } from "./send-panel.js";
import { STYLES } from "./styles.js";
import { createTextMarks } from "./text-marks.js";
import { createToolbar } from "./toolbar.js";
import { createTooltip } from "./tooltip.js";
import { createUndo } from "./undo.js";

/** How often the page is checked for a new address or changed text. No event tells of every such change. */
const CHECK_EVERY = 500;
/** A remark that another page asked for waits this many checks, since an app can draw its page after it loads. */
const WAITING_CHECKS = 10;
/** After a search that didn't find everything, the next is this many checks later, since each reads the whole page. */
const CHECKS_BETWEEN_SEARCHES = 4;
/** Under this width, the panel is a sheet over the toolbar. */
const WIDE = 700;
/** A comment goes beside the pin of anything taller than this, since its other end would be far away. */
const TALL = 160;
/** Events that would reach the page's own listeners, like one that closes a menu on any click. */
const POINTER_EVENTS = ["click", "mousedown", "mouseup", "pointerdown", "pointerup"];
/** Events that comment mode keeps from the page, whatever they're on. */
const MODE_EVENTS = [
	"auxclick",
	"click",
	"dblclick",
	"mousedown",
	"mousemove",
	"mouseup",
	"pointercancel",
	"pointerdown",
	"pointermove",
	"pointerup",
] as const;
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
	"mouseout",
	"mouseover",
	"paste",
	"pointerout",
	"pointerover",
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

interface Interface {
	/** Opens a comment on what was right-clicked, or starts comment mode when that isn't known. */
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
	let isPanelOpen = false;
	let isChoosing = false;
	/** What the person changed here, which an answer about the settings from before can't undo. */
	const changedSettings: Partial<Settings> = {};
	/** The remark that this page was opened for, until its place is on it. */
	let arriving: { checks: number; id: string } | undefined;
	let mode: CommentMode | undefined;
	/** Ends what listens to the page only in comment mode. */
	let modeEnding = new AbortController();
	/** What the page had focused before comment mode. */
	let returnTo: HTMLElement | undefined;
	/** Where the pointer is on the page, unless it's on the interface. */
	let pointer: { x: number; y: number } | undefined;
	let rightClicked: Clicked;
	let letterKeys = false;
	let selected: Range | undefined;
	let current: string | undefined;
	let href = location.href;
	let contentChanged = false;
	/** How many checks go by before what's lost is looked for again. */
	let checksToSearch = 0;
	let pageChanged = false;
	let pointerIsDown = false;
	/** Where the pointer moved to last, on the page or on the interface. */
	let movedTo = { x: -1, y: -1 };
	/** The part of the interface that the pointer is on. */
	let pointed: Element | undefined;
	let isPlacing = false;
	let isCapturing = false;
	/** Whether the last key was one that moves the focus. */
	let movesFocus = false;
	/** What was typed before the comment opened. */
	let typedAhead = "";

	const areaMarks = element("div", { className: "area-marks" });
	const subjectMark = element("div", { className: "crop current", hidden: true });
	const hint = element(
		"p",
		{ className: "hint", hidden: true },
		"Click anything to comment on it. Drag over text to quote it, or from anywhere else to mark an area. Esc leaves.",
	);
	const pictureView = createPictureView();
	const undo = createUndo(restoreRemark, focusHome);
	const status = element("p", { className: "unseen", role: "status" });
	const notices = createNotices();
	const commentButton = button(
		{ className: "comment-button", hidden: true },
		commentOnSelection,
		"Comment ",
		element("span", { className: "shortcut" }, "⌥C"),
	);
	commentButton.setAttribute("aria-keyshortcuts", "Alt+C");
	const toolbar = createToolbar({
		comment: toggleMode,
		freeBox,
		move: (place) => {
			saveSettings({ toolbar: place });
			announce(`The toolbar is ${place === "center" ? "in the center" : `on the ${place}`}`);
		},
		send: () => {
			if (sendPanel.canSend()) {
				sendPanel.send();
				// The panel shows how it goes, and the focus stays on the button.
				setChoosing(true);
			} else {
				openChoices();
			}
		},
		showChoices: openChoices,
		toggleChoices: () => {
			if (isChoosing) {
				closeChoices();
			} else {
				openChoices();
			}
		},
		toggleRemarks: togglePanel,
		turnOff: () => {
			ask("turnOff", {}).catch(fail);
		},
	});
	const onThisPage = (remark: Remark) => remark.address === view.address;
	/** Where a remark is about on this page. Another page's remark has no place here. */
	const placeOf = (remark: Remark) => (onThisPage(remark) ? pins.placeOf(remark) : undefined);
	const pins = createPins(textMarks, covers, (id) => {
		const remark = view.remarks.find((each) => each.id === id);
		if (remark) {
			comments.edit(remark);
		}
	});
	const panel = createPanel({
		ask,
		collapse: closePanel,
		edit: (remark) => comments.edit(remark, { isInRow: true }),
		failed: fail,
		hasSides: isWide,
		isOnPage: (remark) => placeOf(remark) !== undefined,
		open: openRemark,
		openPicture: ({ id }) => pictureView.open(() => ask("image", { id }), fail),
		reach: (remark) => select(remark),
		remove: ({ id }) => {
			comments.remove(id).catch(fail);
		},
		setLetterKeys: (isOn) => saveSettings({ letterKeys: isOn }),
		setSide: (side) => {
			saveSettings({ side });
			announce(`The remarks are on the ${side}`);
		},
	});
	const sendPanel = createSendPanel({
		announce,
		ask,
		changed,
		destinationChanged: updateToolbar,
		endedUnseen: (text) => notices.show(ENDED_SEND, text),
		hasUnsaved: () => comments.hasUnsaved(),
	});
	const comments = createComments({
		announce,
		ask,
		changed,
		deleted: (id) => undo.offer(id),
		fail,
		focusAfter,
		hasMoved: () => location.href !== href && (checkAddress(), true),
		hide: hideComment,
		made: (id, place) => {
			if (place?.kind === "element") {
				pins.know(id, place.element);
			}
		},
		placeOf,
		show: showComment,
		takePicture,
		typed: () => {
			mode?.follow();
			sendPanel.update(view);
		},
		typedAhead: () => {
			const typed = typedAhead;
			typedAhead = "";
			return typed;
		},
		view: () => view,
	});
	const tooltip = createTooltip();
	/** What comes and goes above the toolbar. */
	const stacked = [notices.element, undo.element, sendPanel.element];
	/** What shows over the page's popovers. Comment mode's cover stays under them, or a press on it would close them. */
	const front = element(
		"div",
		{ className: "front", popover: "manual" },
		areaMarks,
		subjectMark,
		pins.element,
		element(
			"div",
			{ className: "dock" },
			element("div", { className: "messages" }, notices.element, undo.element, hint),
			panel.element,
			sendPanel.element,
			element("div", { className: "bar" }, toolbar.element),
		),
		commentButton,
		pictureView.element,
		tooltip.element,
	);
	const layer = element(
		"div",
		{ className: "layer" },
		front,
		element("div", { className: "shield" }),
		status,
	);
	root.append(layer);

	/** Puts the interface over the popovers that are open. A modal dialog blocks it, so it stays under one. */
	function comeToFront() {
		if (!pictureView.isOpen() && !document.querySelector(":modal")) {
			front.hidePopover();
			front.showPopover();
		}
	}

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

	function applySettings({
		isFolded,
		letterKeys: areLetters,
		shortcut,
		side,
		toolbar: place,
	}: Partial<Settings>) {
		if (areLetters !== undefined) {
			letterKeys = areLetters;
			toolbar.setLetterKeys(areLetters);
			panel.setLetterKeys(areLetters);
		}
		if (side !== undefined) {
			layer.dataset["side"] = side;
			panel.setSide(side);
		}
		if (place !== undefined) {
			layer.dataset["toolbar"] = place;
			toolbar.setPlace(place);
		}
		if (shortcut !== undefined) {
			toolbar.setShortcut(shortcut);
		}
		if (isFolded !== undefined) {
			setPanel(!isFolded);
		}
		followPage();
	}

	function saveSettings(input: Partial<Omit<Settings, "shortcut">>) {
		Object.assign(changedSettings, input);
		applySettings(input);
		ask("saveSettings", input).catch(fail);
	}

	/** Everything that covers the page, and the part of the window that the panel and the toolbar leave free. */
	function covers() {
		return { free: freeBox(), parts: boxesOf(panel.element, toolbar.element, ...stacked) };
	}

	function freeBox(): DOMRect {
		const list = panel.element.getBoundingClientRect();
		const { top } = toolbar.element.getBoundingClientRect();
		if (isEmpty(list)) {
			return new DOMRect(0, 0, innerWidth, top);
		}
		if (!isWide()) {
			return new DOMRect(0, 0, innerWidth, Math.min(list.top, top));
		}
		const isLeft = layer.dataset["side"] === "left";
		return new DOMRect(isLeft ? list.width : 0, 0, innerWidth - list.width, top);
	}

	/** Where a place can scroll to: over what's stacked on the toolbar. */
	function openBox(): DOMRect {
		const free = freeBox();
		const over = Math.min(free.bottom, ...boxesOf(...stacked).map(({ top }) => top)) - free.top;
		return new DOMRect(free.x, free.y, free.width, over);
	}

	function updateToolbar() {
		const destination = sendPanel.destination();
		toolbar.update({ destination, isChoosing, isPanelOpen, view });
	}

	function setView(next: SiteView) {
		const isNewPage = next.address !== view.address;
		let keptText = false;
		if (isNewPage) {
			// The page moved on without a reload. Its unsaved text is kept, and opens again there.
			keptText = comments.leavePage();
			current = undefined;
			rightClicked = undefined;
			arriving = undefined;
			notices.clear(PROBLEM);
		}
		view = next;
		comments.leaveLostRemark();
		findRemarks();
		showMarks();
		panel.update(view);
		sendPanel.update(view);
		updateToolbar();
		if (keptText) {
			fail("The page changed. The comment you were writing is kept, and opens again on its page.");
		}
		if (isNewPage) {
			comments.readDraft().catch(fail);
			sendPanel.readTarget();
			ask("takeSelection", {}).then((id) => {
				if (id !== null && view.address === next.address) {
					arriving = { checks: WAITING_CHECKS, id };
					arrive();
				}
			}, fail);
		}
	}

	/** Shows the remark that this page was opened for, once its place is on the page. */
	function arrive() {
		const remark = view.remarks.find(({ id }) => id === arriving?.id);
		if (!arriving || !remark || !onThisPage(remark) || comments.open()) {
			arriving = undefined;
			return;
		}
		if (placeOf(remark) || arriving.checks === 0) {
			arriving = undefined;
			select(remark);
		} else {
			arriving.checks -= 1;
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
		const here = view.remarks.flatMap((remark, index) =>
			onThisPage(remark) ? [{ number: index + 1, remark }] : [],
		);
		const comment = comments.open();
		const lit = comment?.remarkId ?? current;
		const isNew = comment !== undefined && comment.remarkId === undefined;
		panel.setCurrent(isNew ? undefined : lit);
		pins.update(here, {
			current: isNew ? undefined : lit,
			next:
				isNew && comment?.place
					? { number: view.remarks.length + 1, place: comment.place }
					: undefined,
		});
		areaMarks.replaceChildren(
			...here.flatMap(({ remark }) =>
				remark.kind === "area" ? [areaMark(remark.area, !isNew && remark.id === lit)] : [],
			),
		);
		const place = litPlace();
		textMarks.setCurrent(mode?.draggedText() ?? rangeIn(place));
		hint.hidden = !mode || view.remarks.length > 0 || comment !== undefined;
		followPage();
	}

	/** Where the comment that's open is about, or else the remark that was chosen in the list. */
	function litPlace(): Place | undefined {
		const comment = comments.open();
		if (comment) {
			return comment.place;
		}
		const remark = view.remarks.find(({ id }) => id === current);
		return remark && placeOf(remark);
	}

	/** Puts every part that belongs to a place on the page where that place is now. */
	function followPage() {
		areaMarks.style.transform = `translate(${-scrollX}px, ${-scrollY}px)`;
		pins.place();
		const comment = comments.open();
		const place = litPlace();
		const isNewArea = comment?.remarkId === undefined && comment?.subject.kind === "area";
		subjectMark.hidden = !(place?.kind === "element" || (place && isNewArea));
		if (place && !subjectMark.hidden) {
			placeBox(subjectMark, boxOf(place));
		}
		if (comment && !comment.isInRow) {
			placeComment(comment);
		}
		if (!commentButton.hidden && selected) {
			placeUnder(commentButton, endOf(selected), freeBox());
		}
		mode?.follow();
		tooltip.follow();
	}

	function placeComment({ composer, place, remarkId }: OpenComment) {
		const box = place && boxOf(place);
		const pin = pins.boxOf(remarkId);
		const free = freeBox();
		if (box && !isEmpty(box) && box.height <= TALL) {
			placeUnder(composer.element, box, free);
		} else if (pin) {
			placeAside(composer.element, pin, free);
		} else {
			placeUnder(composer.element, new DOMRect(free.x + free.width / 2, free.bottom, 0, 0), free);
		}
	}

	/** Follows the page at the next frame, however many changes ask for it. */
	function followSoon() {
		if (!isPlacing) {
			isPlacing = true;
			requestAnimationFrame(() => {
				isPlacing = false;
				if (!signal.aborted) {
					followPage();
				}
			});
		}
	}

	function togglePanel() {
		// A narrow window has room for one of the two, so the choices go first.
		if (isPanelOpen && (isWide() || !isChoosing)) {
			closePanel();
			return;
		}
		if (!isWide()) {
			setChoosing(false);
		}
		saveSettings({ isFolded: false });
		sendPanel.readTarget();
		panel.element.focus();
	}

	/** Folds the panel into its button in the toolbar. A page that has the focus keeps it. */
	function closePanel() {
		const hadFocus = root.activeElement !== null;
		const comment = comments.open();
		if (comment?.isInRow) {
			leaveRow(comment);
		}
		current = undefined;
		saveSettings({ isFolded: true });
		showMarks();
		if (hadFocus) {
			toolbar.remarksButton.focus();
		}
	}

	function setPanel(isOpen: boolean) {
		isPanelOpen = isOpen;
		panel.element.hidden = !isOpen;
		layer.classList.toggle("has-panel", isOpen);
		panel.update(view);
		updateToolbar();
	}

	function openChoices() {
		if (!isChoosing) {
			setChoosing(true);
			sendPanel.open();
		}
		sendPanel.element.focus();
	}

	function closeChoices() {
		setChoosing(false);
		toolbar.changeButton.focus();
	}

	function setChoosing(isOpen: boolean) {
		isChoosing = isOpen;
		sendPanel.element.hidden = !isOpen;
		layer.classList.toggle("is-choosing", isOpen);
		if (isOpen) {
			notices.clear(ENDED_SEND);
		}
		updateToolbar();
		followSoon();
	}

	/** Moves unsaved text from its row to its pin, since the list closes. */
	function leaveRow(open: OpenComment) {
		if (!open.composer.isChanged()) {
			comments.closeUnchanged();
			return;
		}
		open.isInRow = false;
		front.append(open.composer.element);
		if (open.remarkId !== undefined) {
			panel.setEditor(open.remarkId, undefined);
		}
	}

	/** Goes to a remark from its row. One of another page opens that page, which then shows it. */
	function openRemark(remark: Remark) {
		if (onThisPage(remark)) {
			select(remark);
			return;
		}
		ask("keepSelection", { id: remark.id }).then(() => location.assign(remark.address), fail);
	}

	/** Makes a remark stand out, and scrolls to its place when it's on this page. */
	function select(remark: Remark) {
		current = remark.id;
		const place = placeOf(remark);
		if (place) {
			bringToMiddle(place, openBox());
		}
		showMarks();
	}

	function showComment({ composer, isInRow, remarkId }: OpenComment) {
		commentButton.hidden = true;
		mode?.leave();
		if (isInRow && remarkId !== undefined) {
			panel.setEditor(remarkId, composer.element);
		} else {
			front.append(composer.element);
		}
		showMarks();
		sendPanel.update(view);
	}

	function hideComment({ composer, isInRow, remarkId }: OpenComment) {
		composer.element.remove();
		if (isInRow && remarkId !== undefined) {
			panel.setEditor(remarkId, undefined);
		}
		showMarks();
		sendPanel.update(view);
	}

	function focusHome() {
		(mode?.element ?? toolbar.commentButton).focus();
	}

	/** Goes back to where a comment was opened from, or on to the next one. */
	function focusAfter(done: "cancelled" | "deleted" | "saved", closed: OpenComment) {
		const { isInRow, remarkId } = closed;
		if (remarkId !== undefined && done !== "deleted") {
			if (!(isInRow ? panel.focusOpener(remarkId) : pins.focus(remarkId))) {
				focusHome();
			}
		} else if (done === "saved" && !mode) {
			toolbar.remarksButton.focus();
		} else {
			focusHome();
		}
	}

	function restoreRemark(id: string) {
		ask("restoreRemark", { id }).then((next) => {
			changed(next);
			announce(`Remark ${next.remarks.findIndex((remark) => remark.id === id) + 1} is back`);
			if (isPanelOpen) {
				panel.focusRow(id);
			} else if (!pins.focus(id)) {
				focusHome();
			}
		}, fail);
	}

	function commentOnSelection() {
		if (selected && comments.canStart()) {
			commentOnRange(selected);
		}
	}

	function commentOnRange(range: Range) {
		const quote = quoteOf(range);
		if (quote) {
			commentButton.hidden = true;
			comments.start({ ...quote, kind: "text" }, { kind: "text", range }).catch(fail);
		}
	}

	function commentOnElement(target: Element) {
		const comment = comments.open();
		if (comment?.place?.kind === "element" && comment.place.element === target) {
			// A double click is still one comment.
			comment.composer.focus();
		} else if (comments.canStart()) {
			commentButton.hidden = true;
			comments.start(describeElement(target), { element: target, kind: "element" }).catch(fail);
		}
	}

	function toggleMode() {
		if (mode) {
			stopMode();
		} else {
			startMode();
		}
	}

	function startMode() {
		if (mode || !comments.canStart()) {
			return;
		}
		comments.closeUnchanged();
		notices.clearAll();
		commentButton.hidden = true;
		returnTo = focusedElement(host);
		mode = createCommentMode(
			host,
			{
				announce,
				draw: (area) => {
					if (comments.canStart()) {
						const onPage = { ...area, x: area.x + scrollX, y: area.y + scrollY };
						const place = { area: onPage, kind: "area" as const };
						comments.start(place, place).catch(fail);
					}
				},
				isBusy: comments.hasUnsaved,
				pin: commentOnElement,
				quote: (range) => {
					if (comments.canStart()) {
						commentOnRange(range);
					}
				},
				showText: (range) => textMarks.setCurrent(range ?? rangeIn(litPlace())),
			},
			{ focused: returnTo?.matches(":focus-visible") ? returnTo : undefined, pointer },
		);
		layer.prepend(mode.element);
		front.prepend(...mode.marks);
		comeToFront();
		mode.element.focus({ preventScroll: true });
		modeEnding = new AbortController();
		const inMode = { capture: true, passive: false, signal: modeEnding.signal };
		for (const type of MODE_EVENTS) {
			addEventListener(type, onModeEvent, inMode);
		}
		addEventListener(
			"wheel",
			(event) => {
				if (event.isTrusted && isOnCover(event) && mode?.wheel(event)) {
					event.stopImmediatePropagation();
					event.preventDefault();
				}
			},
			inMode,
		);
		toolbar.setCommenting(true);
		showMarks();
	}

	function stopMode() {
		modeEnding.abort();
		for (const part of mode ? [mode.element, ...mode.marks] : []) {
			part.remove();
		}
		mode = undefined;
		toolbar.setCommenting(false);
		showMarks();
		if (returnTo?.isConnected) {
			returnTo.focus({ preventScroll: true });
		} else {
			toolbar.commentButton.focus();
		}
	}

	const isOnCover = ({ clientX, clientY, target }: MouseEvent) =>
		target === host &&
		mode !== undefined &&
		mode.element.contains(root.elementFromPoint(clientX, clientY));

	/**
	 * Gives comment mode the pointer, and keeps every press from the page. A popover is over the cover, so its
	 * events come from the page. A modal dialog's do too, but a comment on it couldn't be written.
	 */
	function onModeEvent(event: MouseEvent) {
		if (panel.isDragged() || toolbar.isDragged()) {
			return;
		}
		// A page's made-up event can end a drag, and do nothing else.
		if (!mode || (!event.isTrusted && event.type !== "pointercancel")) {
			return;
		}
		const isOurs = event.target === host;
		if (isOurs && !isCapturing && !mode.isPressed() && !isOnCover(event)) {
			if (event.type === "pointermove") {
				mode.leave();
			}
			return;
		}
		event.stopImmediatePropagation();
		event.preventDefault();
		if (!isCapturing && isPointerEvent(event) && (isOurs || !isInModal(event))) {
			mode.point(event);
		}
	}

	/**
	 * Captures a place without the interface or its marks. They come back as soon as Safari has the window, and the
	 * capture is cropped and encoded after.
	 */
	async function takePicture(place: Place): Promise<Taken> {
		isCapturing = true;
		typedAhead = "";
		bringIntoView(place);
		layer.classList.add("is-hidden");
		textMarks.hide();
		// The browser paints a selection over the page too.
		getSelection()?.removeAllRanges();
		try {
			// The first frame starts before the page is painted without them, and the second one after.
			await nextFrame();
			await nextFrame();
			const { area, isPart } = pictureArea(place);
			const { captureId } = await ask("capture", { area, viewportWidth: innerWidth });
			return { area, captureId, isPart };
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
		if (comments.open() || mode || isCapturing || pointerIsDown) {
			return;
		}
		selected = selectedText();
		commentButton.hidden = !selected;
		followPage();
	}

	/** Comments on what was right-clicked, for the item in the menu. */
	function commentOnThis() {
		if (!comments.canStart()) {
			return;
		}
		// The menu takes the pointer, so the page may never hear that the button went up.
		pointerIsDown = false;
		const clicked = rightClicked ?? clickedBefore();
		rightClicked = undefined;
		if (clicked?.kind === "text") {
			commentOnRange(clicked.range);
		} else if (clicked) {
			commentOnElement(clicked.element);
		} else {
			startMode();
		}
	}

	function onKeyDown(event: KeyboardEvent) {
		if (!event.isTrusted) {
			return;
		}
		if (isCapturing) {
			// The comment isn't open yet. What's typed goes in it, and a space can't scroll the page.
			if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) {
				typedAhead += event.key;
			}
			event.stopImmediatePropagation();
			event.preventDefault();
			return;
		}
		movesFocus = event.key === "Tab" || event.key.startsWith("Arrow");
		if (event.key === "Shift") {
			mode?.shift(true);
		}
		const isOurs = event.target === host;
		if (isOurs) {
			event.stopImmediatePropagation();
		}
		if (!event.isComposing && handleKey(event, isOurs)) {
			event.stopImmediatePropagation();
			event.preventDefault();
		}
	}

	/** Does what a key means in the interface, and says whether it meant anything. */
	function handleKey(event: KeyboardEvent, isOurs: boolean): boolean {
		if (pictureView.isOpen()) {
			if (event.key === "Escape") {
				pictureView.close();
				return true;
			}
			return false;
		}
		const focused = isOurs ? root.activeElement : undefined;
		const comment = comments.open();
		const isTyping = takesText(isOurs ? (focused ?? null) : focusedInside(document.activeElement));
		if (handleShortcut(event, isOurs, isTyping)) {
			return true;
		}
		if (event.key === "Escape") {
			return escape(isOurs);
		}
		if (comment?.composer.element.contains(focused ?? null)) {
			if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
				void comment.composer.submit();
				return true;
			}
			return false;
		}
		if (mode && (!isOurs || focused === mode.element)) {
			return mode.key(event);
		}
		return isOurs && (panel.key(event) || toolbar.key(event.key));
	}

	function handleShortcut(event: KeyboardEvent, isOurs: boolean, isTyping: boolean): boolean {
		const { altKey, code, ctrlKey, key, metaKey, repeat, shiftKey } = event;
		if (ctrlKey || shiftKey || repeat) {
			return false;
		}
		if (altKey && !metaKey && code === "KeyC") {
			// On a Mac it also types "ç", so a field gets it unless there's a selection to quote.
			if (isTyping && (isOurs || commentButton.hidden)) {
				return false;
			}
			commentWithKey();
			return true;
		}
		if (isTyping || altKey) {
			return false;
		}
		const letter = key.toLowerCase();
		if (metaKey) {
			return isOurs && letter === "z" && undo.undo();
		}
		if (!letterKeys) {
			return false;
		}
		if (letter === "c") {
			if (mode) {
				stopMode();
			} else {
				commentWithKey();
			}
			return true;
		}
		if (letter === "r") {
			togglePanel();
			return true;
		}
		return false;
	}

	/** Quotes the text that's selected, or starts comment mode. */
	function commentWithKey() {
		if (commentButton.hidden) {
			startMode();
		} else {
			commentOnSelection();
		}
	}

	/** Undoes one thing: the open comment, then comment mode, then the choices or the panel. The page keeps its own Esc. */
	function escape(isOurs: boolean): boolean {
		if (!mode && !isOurs) {
			return false;
		}
		const comment = comments.open();
		tooltip.close();
		if (comment) {
			comment.composer.cancel();
		} else if (mode) {
			stopMode();
		} else if (isChoosing) {
			closeChoices();
		} else if (isPanelOpen) {
			closePanel();
		}
		return true;
	}

	const captured = { capture: true, signal };
	addEventListener("keydown", onKeyDown, captured);
	addEventListener("keyup", ({ key }) => key === "Shift" && mode?.shift(false), captured);
	for (const type of KEPT_EVENTS) {
		addEventListener(
			type,
			(event) => {
				// During a capture the interface is hidden, so the page has the focus.
				if (event.target === host || (isCapturing && event.isTrusted)) {
					event.stopImmediatePropagation();
					if (type === "input") {
						comments.open()?.composer.typed();
					}
					if (type.startsWith("pointero") || type.startsWith("focus")) {
						pointAt(event);
					}
				}
			},
			captured,
		);
	}
	for (const type of ["focusin", "focusout", "pointerover"]) {
		// A move from one part of the interface to another never leaves it, so the window doesn't get it.
		root.addEventListener(type, pointAt);
	}
	/** Lights what's pointed at and what has the focus, in the list and on the page, and shows its tooltip. */
	function pointAt(event: Event | PointerEvent) {
		if ("clientX" in event) {
			const { clientX, clientY } = event;
			pointed = root.elementFromPoint(clientX, clientY) ?? undefined;
			// A part that moved under a resting pointer doesn't take the tooltip from the one with the focus.
			if (clientX !== movedTo.x || clientY !== movedTo.y) {
				tooltip.pointAt(pointed);
			}
			light();
		} else {
			// The focus is where it goes only after the event.
			requestAnimationFrame(() => {
				// After a save or a close, the focus moves by itself, and a tooltip there would only cover the page.
				tooltip.focusOn(movesFocus ? (root.activeElement ?? undefined) : undefined);
				light();
			});
		}
	}

	function light() {
		const ids = [pointed, root.activeElement].flatMap(
			(part) => part?.closest<HTMLElement>("[data-id]")?.dataset["id"] ?? [],
		);
		pins.light(new Set(ids));
		panel.light(new Set(ids));
	}

	for (const type of POINTER_EVENTS) {
		host.addEventListener(type, (event) => event.stopPropagation());
	}
	addEventListener(
		"pointerdown",
		(event) => {
			pointerIsDown = event.target !== host;
			tooltip.close();
			if (event.isTrusted) {
				const isRight = event.button === 2 || (event.button === 0 && event.ctrlKey);
				const isOnPage = event.target !== host || isOnCover(event);
				rightClicked =
					isRight && isOnPage
						? noteRightClick(event, (point) => pageElementAt(host, point))
						: undefined;
			}
		},
		captured,
	);
	addEventListener(
		"pointermove",
		({ clientX, clientY, target }) => {
			movedTo = { x: clientX, y: clientY };
			pointer = target === host ? undefined : movedTo;
		},
		{ ...captured, passive: true },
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
	addEventListener(
		"toggle",
		({ target }) => {
			if (isAnElement(target) && target.matches(":popover-open")) {
				comeToFront();
			}
		},
		captured,
	);
	document.addEventListener("selectionchange", offerComment, { signal });
	addEventListener("scroll", followPage, { ...captured, passive: true });
	addEventListener("resize", followSoon, { signal });
	document.addEventListener(
		"visibilitychange",
		() => {
			// Another tab with the same site may have changed its remarks, or where they go.
			if (document.visibilityState === "visible") {
				refresh();
				sendPanel.readTarget();
			}
		},
		{ signal },
	);
	addEventListener(
		"focus",
		({ target }) => {
			// A window beside this one may have, too, and no tab was hidden.
			if (target === window) {
				refresh();
			}
		},
		captured,
	);

	const observer = new MutationObserver((changes) => {
		pageChanged = true;
		// Text and elements have to be looked for again. Anything else can only move them.
		contentChanged ||= changes.some(({ type }) => type !== "attributes");
		followSoon();
	});
	observer.observe(document.documentElement, {
		attributes: true,
		characterData: true,
		childList: true,
		subtree: true,
	});

	function checkAddress() {
		if (location.href !== href) {
			href = location.href;
			refresh();
		}
	}

	/** Finds what this page's remarks are about, as the page is now. Only what's lost is looked for, and a quote among other words. */
	function findRemarks() {
		const here = view.remarks.filter(onThisPage);
		textMarks.update(here);
		pins.find(here);
		checksToSearch = here.every(pins.isSure) ? 0 : CHECKS_BETWEEN_SEARCHES;
	}

	function findAgain() {
		checksToSearch = Math.max(0, checksToSearch - 1);
		// A remark that this page was opened for doesn't wait.
		if (contentChanged && (checksToSearch === 0 || arriving)) {
			contentChanged = false;
			// The panel says which remarks are still on the page.
			pageChanged = true;
			findRemarks();
			const comment = comments.open();
			if (comment?.place && isGone(comment.place)) {
				comment.place = findPlace(comment.subject) ?? comment.place;
				if (isGone(comment.place)) {
					checksToSearch = CHECKS_BETWEEN_SEARCHES;
				}
			}
			showMarks();
		}
		if (pageChanged) {
			pageChanged = false;
			panel.update(view);
		}
	}

	const check = setInterval(() => {
		if (!host.isConnected) {
			// The page replaced everything it holds.
			document.documentElement.append(host);
			comeToFront();
		}
		if (view.send.phase === "sending" && !sendPanel.isSending()) {
			// The send was started before a reload, or in another tab.
			refresh();
		}
		checkAddress();
		findAgain();
		comments.openWaiting();
		arrive();
		// An image that loads or an animation moves the page without telling.
		followPage();
	}, CHECK_EVERY);

	document.documentElement.append(host);
	comeToFront();
	applySettings({ letterKeys, side: "right", toolbar: "center" });
	ask("settings", {}).then((settings) => applySettings({ ...settings, ...changedSettings }), fail);
	refresh();
	return {
		commentOnThis,
		remove() {
			ending.abort();
			comments.end();
			modeEnding.abort();
			undo.stop();
			observer.disconnect();
			clearInterval(check);
			textMarks.remove();
			host.remove();
		},
	};
}

/** Whether the window has room for a panel at its side. */
const isWide = () => innerWidth >= WIDE;

function nextFrame(): Promise<void> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => resolve());
	});
}

/** Where the parts that show are now. */
const boxesOf = (...parts: Array<HTMLElement>) =>
	parts.map((part) => part.getBoundingClientRect()).filter((box) => !isEmpty(box));

const rangeIn = (place: Place | undefined) => (place?.kind === "text" ? place.range : undefined);

const isPointerEvent = (event: MouseEvent): event is PointerEvent =>
	event.type.startsWith("pointer");

const isAnElement = (target: EventTarget | null): target is Element =>
	target !== null && "nodeType" in target && target.nodeType === Node.ELEMENT_NODE;

/** Whether an event is on a modal dialog of the page, or in one. */
const isInModal = (event: Event) =>
	event.composedPath().some((part) => isAnElement(part) && part.matches(":modal"));

/** What has the focus, also inside components that scripts can look into. */
function focusedInside(focused: Element | null): Element | null {
	const inner = focused?.shadowRoot?.activeElement;
	return inner ? focusedInside(inner) : focused;
}

function areaMark(area: Area, isCurrent: boolean): HTMLElement {
	const mark = element("div", { className: isCurrent ? "crop current" : "crop" });
	placeBox(mark, area);
	return mark;
}
