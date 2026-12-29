// The types that cross between the extension's scripts.

/** The browser and window a remark was made in. */
export interface Environment {
	viewportWidth: number;
	viewportHeight: number;
	pixelRatio: number;
	/** Its name and version, like "Safari 27.0". */
	browser: string;
	colorScheme: "light" | "dark";
}

export interface TextSubject {
	kind: "text";
	quote: string;
	/** Some text on either side of the quote, to find it again after a reload. */
	before: string;
	after: string;
}

export interface AreaSubject {
	kind: "area";
	/** Where the area was drawn, from the top left of the page. */
	area: Area;
}

export interface ElementSubject {
	kind: "element";
	selector: string;
	role: string;
	/** What the element says, 200 characters at most. */
	text: string;
}

/** What a remark is about. */
export type Subject = TextSubject | AreaSubject | ElementSubject;

export type Remark = Subject & {
	id: string;
	/** The page it's on. */
	address: string;
	comment: string;
	/**
	 * Whether it has a screenshot, and whether that shows its whole subject. The screenshot is read with the
	 * `image` request, since it can hold several megabytes.
	 */
	picture: "none" | "whole" | "part";
	/** Absent on a remark from before the extension recorded it. */
	environment?: Environment;
};

export interface Target {
	workspaceId: string;
	projectId: string;
	agentId: string;
}

/** A label of a workspace's issues. */
export interface Label {
	id: string;
	name: string;
	/** As Multica gives it, like "#16a34a". Check that it's six hex digits before it goes in a style. */
	color: string;
}

/** Where the site's last send stands. */
export type SendState =
	| { phase: "idle" }
	/** `lockedIds` are the remarks in the review, which can't change until it settles. */
	| { phase: "sending"; lockedIds: Array<string> }
	/** Multica never accepted the review. The next send starts over with the current remarks. */
	| { phase: "refused"; reason: string }
	/** Multica may have accepted the review. The next send repeats it as it was. */
	| { phase: "unconfirmed"; reason: string; lockedIds: Array<string> }
	/** `lostImages` counts the screenshots Multica left off the message. */
	| { phase: "sent"; url: string; lostImages: number };

/** What the extension holds for the site a page belongs to. */
export interface SiteView {
	/** The page that asked. */
	address: string;
	/** The whole site's remarks, in the order they were made. A remark's number is its place here. */
	remarks: Array<Remark>;
	/** The title of each page that has remarks, by its address. */
	titles: Record<string, string>;
	send: SendState;
	/** The labels chosen for this review. They're always from the workspace of the site's saved target. */
	labels?: Array<Label>;
	/** Why the remarks of an earlier version aren't here, when they couldn't be moved. Only `review` tells. */
	moveProblem?: string;
}

export interface Settings {
	/** The side of the window the remarks panel is on, for this site. */
	side: "left" | "right";
	/** Whether the remarks panel is folded away, for this site. */
	isFolded: boolean;
	/** Where the toolbar is, for this site. */
	toolbar: "left" | "center" | "right";
	/** Whether single letters are shortcuts, for every site. */
	letterKeys: boolean;
	/** Safari's own shortcut for review mode, as Safari writes it. Read only. */
	shortcut?: string;
}

/** Unsaved text on a page. */
export interface Draft {
	/** The saved remark it edits. Absent on a new one. */
	remarkId?: string;
	subject: Subject;
	comment: string;
}

export interface Option {
	id: string;
	name: string;
}

export interface Size {
	width: number;
	height: number;
}

/** A rectangle in CSS pixels. */
export interface Area extends Size {
	x: number;
	y: number;
}

/** Each request the content script can make, with what it carries and what comes back. */
export interface Requests {
	review: { input: object; output: SiteView };
	addRemark: {
		input: {
			subject: Subject;
			comment: string;
			/** The page's title. */
			title: string;
			environment: Environment;
			pngBase64?: string;
			/** Whether the screenshot shows only a part of the subject. */
			isPart?: boolean;
		};
		output: SiteView;
	};
	editRemark: { input: { id: string; comment: string }; output: SiteView };
	/** The remark can be put back with `restoreRemark` for at least 8 seconds. */
	deleteRemark: { input: { id: string }; output: SiteView };
	/** Puts a deleted remark back in its place, with its screenshot. */
	restoreRemark: { input: { id: string }; output: SiteView };
	/** A remark's screenshot, as base64. */
	image: { input: { id: string }; output: string };
	/** A remark's screenshot as the panel lists it, as base64. It's small, and made the first time it's asked for. */
	thumbnail: { input: { id: string }; output: string };
	/**
	 * Captures an area, which counts from the top left of what's on screen. Hide the interface first: it can come
	 * back with the answer. The tab's next capture replaces this one.
	 */
	capture: { input: { area: Area; viewportWidth: number }; output: { captureId: string } };
	/** A capture's area drawn at another size in pixels, as base64. Ask for it before `picture`. */
	preview: { input: { captureId: string; size: Size }; output: string };
	/** A capture's area at its full resolution, as base64. It's given once, and the capture is gone after it. */
	picture: { input: { captureId: string }; output: string };
	/** `selected` is the site's last choice, when it's still there. */
	workspaces: { input: object; output: { workspaces: Array<Option>; selected?: string } };
	targets: {
		input: { workspaceId: string };
		output: {
			projects: Array<Option>;
			agents: Array<Option>;
			selectedProject?: string;
			selectedAgent?: string;
		};
	};
	/** Where one click sends the site's review, read from Multica each time, or `null` when it has to be chosen. */
	sendTarget: { input: object; output: { target: Target; agentName: string } | null };
	/** The labels a review can ask for in a workspace, read from Multica each time. */
	labels: { input: { workspaceId: string }; output: Array<Label> };
	/**
	 * Saves the site's target and the labels of its next review together. It's refused while a review is being
	 * sent or is unconfirmed. A label that was chosen before can stay, even when it's gone from Multica.
	 */
	choose: {
		input: Target & { agentName: string; labelIds: Array<string> };
		output: SiteView;
	};
	/**
	 * Sends the whole site's remarks. An unconfirmed review is sent again to its own target, whatever this one says.
	 * With `labelIds`, the target and the labels have to be the ones `choose` saved, or it fails with
	 * `choice_changed`. Without it, the review asks for no labels.
	 */
	send: {
		input: Target & { agentName: string; labelIds?: Array<string> };
		output: SiteView;
	};
	/** Sends an unconfirmed review again. It never starts a new one, even if the review has settled since. */
	retry: { input: object; output: SiteView };
	/** Gives up on what's unconfirmed and unlocks its remarks. The agent may then get them twice. */
	startOver: { input: object; output: SiteView };
	settings: { input: object; output: Settings };
	saveSettings: { input: Partial<Omit<Settings, "shortcut">>; output: Settings };
	/** The page's unsaved text. */
	draft: { input: object; output: Draft | null };
	/** Keeps the page's unsaved text until Safari quits. `null` removes it. */
	keepDraft: { input: { draft: Draft | null }; output: null };
	/** Notes a remark of another page of the site, to be shown once this tab is there. */
	keepSelection: { input: { id: string }; output: null };
	/** The remark that was noted for this tab. It's given once. */
	takeSelection: { input: object; output: string | null };
	turnOff: { input: object; output: null };
}

export type RequestType = keyof Requests;

export type Request<T extends RequestType = RequestType> = {
	[K in T]: { type: K } & Requests[K]["input"];
}[T];

export type Reply<T> = { ok: true; value: T } | { ok: false; code: string; message: string };

/** What the background script tells a page's content script. */
export interface TurnedOff {
	type: "turnedOff";
}

/** Asks for a comment on what the person right-clicked. */
export interface CommentOnThis {
	type: "commentOnThis";
	/** The text that was selected, as Safari gives it. A right-click on text selects the word under it. */
	selectionText?: string;
}

export type PageMessage = TurnedOff | CommentOnThis;
