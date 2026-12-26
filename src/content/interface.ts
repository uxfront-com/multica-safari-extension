import type { Area, Remark, Requests, RequestType, SiteView } from "../shared/messages.js";
import { reasonOf } from "./ask.js";
import type { Ask } from "./ask.js";
import { placeAside, placeUnder, TOOLBAR_ROOM } from "./beside.js";
import { createCommentMode, pageElementAt, placeBox } from "./comment-mode.js";
import type { CommentMode } from "./comment-mode.js";
import { createComments } from "./comments.js";
import type { OpenComment, Picture } from "./comments.js";
import { button, element } from "./dom.js";
import { describeElement } from "./element.js";
import { takesText } from "./letter-keys.js";
import { createNotices } from "./notices.js";
import { createPictureView } from "./picture.js";
import { createPins, findPlace } from "./pins.js";
import { boxOf, bringIntoView, endOf, isEmpty, isGone, pictureArea } from "./place.js";
import type { Place } from "./place.js";
import { quoteOf } from "./quote.js";
import { clickedBefore, focusedElement, noteRightClick, selectedText } from "./right-click.js";
import type { Clicked } from "./right-click.js";
import { createSendPanel } from "./send-panel.js";
import { createSidebar } from "./sidebar.js";
import { STYLES } from "./styles.js";
import { createTextMarks } from "./text-marks.js";
import { createToolbar } from "./toolbar.js";
import type { Sheet } from "./toolbar.js";
import { createUndo } from "./undo.js";

/** How often the page is checked for a new address or changed text. No event tells of every such change. */
const CHECK_EVERY = 500;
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
	let openSheet: Sheet | undefined;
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
	let pageChanged = false;
	let pointerIsDown = false;
	let isPlacing = false;
	let isCapturing = false;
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
		toggle: toggleSheet,
		turnOff: () => {
			ask("turnOff", {}).catch(fail);
		},
	});
	const pins = createPins(textMarks, toolbar.element, (id) => {
		const remark = view.remarks.find((each) => each.id === id);
		if (remark) {
			comments.edit(remark);
		}
	});
	const sidebar = createSidebar({
		ask,
		edit: (remark) => comments.edit(remark, { isInRow: true }),
		failed: fail,
		isOnPage: (remark) => pins.placeOf(remark) !== undefined,
		openPicture: ({ id }) => pictureView.open(() => ask("image", { id }), fail),
		remove: ({ id }) => {
			comments.remove(id).catch(fail);
		},
		select,
		setLetterKeys: (isOn) => {
			setLetterKeys(isOn);
			ask("saveSettings", { letterKeys: isOn }).catch(fail);
		},
	});
	const sendPanel = createSendPanel({
		announce,
		ask,
		changed,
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
		placeOf: (remark) => pins.placeOf(remark),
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
	const sheets = { remarks: sidebar.element, send: sendPanel.element };
	const layer = element(
		"div",
		{ className: "layer" },
		areaMarks,
		subjectMark,
		pins.element,
		sidebar.element,
		sendPanel.element,
		element("div", { className: "messages" }, notices.element, undo.element, hint),
		toolbar.element,
		commentButton,
		pictureView.element,
		element("div", { className: "shield" }),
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

	function setLetterKeys(isOn: boolean) {
		letterKeys = isOn;
		toolbar.setLetterKeys(isOn);
		sidebar.setLetterKeys(isOn);
	}

	function setView(next: SiteView) {
		const isNewPage = next.address !== view.address;
		let keptText = false;
		if (isNewPage) {
			// The page moved on without a reload. Its unsaved text is kept, and opens again there.
			keptText = comments.leavePage();
			current = undefined;
			rightClicked = undefined;
			notices.clear(PROBLEM);
		}
		view = next;
		comments.leaveLostRemark();
		textMarks.update(view.remarks.filter(onThisPage));
		showMarks();
		toolbar.update(view, openSheet);
		sidebar.update(view);
		sendPanel.update(view);
		if (keptText) {
			fail("The page changed. The comment you were writing is kept, and opens again on its page.");
		}
		if (isNewPage) {
			comments.readDraft().catch(fail);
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
		return remark && pins.placeOf(remark);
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
			placeUnder(commentButton, endOf(selected));
		}
		mode?.follow();
	}

	function placeComment({ composer, place, remarkId }: OpenComment) {
		const box = place && boxOf(place);
		const pin = pins.boxOf(remarkId);
		if (box && !isEmpty(box) && box.height <= TALL) {
			placeUnder(composer.element, box);
		} else if (pin) {
			placeAside(composer.element, pin);
		} else {
			placeUnder(composer.element, new DOMRect(innerWidth / 2, innerHeight, 0, 0));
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

	function toggleSheet(sheet: Sheet) {
		if (openSheet === sheet) {
			closeSheet();
		} else {
			showSheet(sheet);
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
		const comment = comments.open();
		if (comment?.isInRow) {
			leaveRow(comment);
		}
		sheets[openSheet].hidden = true;
		openSheet = undefined;
		current = undefined;
		showMarks();
		toolbar.update(view, openSheet);
		opener.focus();
	}

	/** Moves unsaved text from its row to its pin, since the list closes. */
	function leaveRow(open: OpenComment) {
		if (!open.composer.isChanged()) {
			comments.closeUnchanged();
			return;
		}
		open.isInRow = false;
		layer.append(open.composer.element);
		if (open.remarkId !== undefined) {
			sidebar.setEditor(open.remarkId, undefined);
		}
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
		} else if (remark.kind === "element") {
			const place = pins.placeOf(remark);
			if (place?.kind === "element") {
				place.element.scrollIntoView({ behavior: "instant", block: "center", inline: "nearest" });
			}
		} else {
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

	function showComment({ composer, isInRow, remarkId }: OpenComment) {
		commentButton.hidden = true;
		mode?.leave();
		if (isInRow && remarkId !== undefined) {
			sidebar.setEditor(remarkId, composer.element);
		} else {
			layer.append(composer.element);
		}
		showMarks();
		sendPanel.update(view);
	}

	function hideComment({ composer, isInRow, remarkId }: OpenComment) {
		composer.element.remove();
		if (isInRow && remarkId !== undefined) {
			sidebar.setEditor(remarkId, undefined);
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
			if (!(isInRow ? sidebar.focusEdit(remarkId) : pins.focus(remarkId))) {
				focusHome();
			}
		} else if (done === "saved" && !mode) {
			toolbar.sheetButton("remarks").focus();
		} else {
			focusHome();
		}
	}

	function restoreRemark(id: string) {
		ask("restoreRemark", { id }).then((next) => {
			changed(next);
			announce(`Remark ${next.remarks.findIndex((remark) => remark.id === id) + 1} is back`);
			if (openSheet !== "remarks" && !pins.focus(id)) {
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
		mode?.element.remove();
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

	/** Gives comment mode the pointer, and keeps every press from the page, a modal dialog's own included. */
	function onModeEvent(event: MouseEvent) {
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
		if (isOurs && !isCapturing && isPointerEvent(event)) {
			mode.point(event);
		}
	}

	/** Captures a place without the interface or its marks. */
	async function takePicture(place: Place): Promise<Picture> {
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
			const pngBase64 = await ask("capture", { area, viewportWidth: innerWidth });
			return { isPart, pngBase64 };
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
		return isOurs && toolbar.key(event.key);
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
			toggleSheet("remarks");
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

	/** Undoes one thing: the open comment, then comment mode, then the open sheet. The page keeps its own Esc. */
	function escape(isOurs: boolean): boolean {
		if (!mode && !isOurs) {
			return false;
		}
		const comment = comments.open();
		if (comment) {
			comment.composer.cancel();
		} else if (mode) {
			stopMode();
		} else {
			closeSheet();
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
			pointer = target === host ? undefined : { x: clientX, y: clientY };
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
	document.addEventListener("selectionchange", offerComment, { signal });
	addEventListener("scroll", followPage, { ...captured, passive: true });
	addEventListener("resize", followPage, { signal });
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

	function findAgain() {
		if (contentChanged) {
			textMarks.update(view.remarks.filter(onThisPage));
			const comment = comments.open();
			if (comment?.place && isGone(comment.place)) {
				comment.place = findPlace(comment.subject) ?? comment.place;
			}
			showMarks();
		}
		if (pageChanged) {
			sidebar.update(view);
		}
		contentChanged = false;
		pageChanged = false;
	}

	const check = setInterval(() => {
		if (!host.isConnected) {
			// The page replaced everything it holds.
			document.documentElement.append(host);
		}
		if (view.send.phase === "sending" && !sendPanel.isSending()) {
			// The send was started before a reload, or in another tab.
			refresh();
		}
		checkAddress();
		findAgain();
		comments.openWaiting();
		// An image that loads or an animation moves the page without telling.
		followPage();
	}, CHECK_EVERY);

	document.documentElement.append(host);
	toolbar.update(view, openSheet);
	setLetterKeys(letterKeys);
	ask("settings", {}).then((settings) => setLetterKeys(settings.letterKeys), fail);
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

function nextFrame(): Promise<void> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => resolve());
	});
}

const rangeIn = (place: Place | undefined) => (place?.kind === "text" ? place.range : undefined);

const isPointerEvent = (event: MouseEvent): event is PointerEvent =>
	event.type.startsWith("pointer");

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
