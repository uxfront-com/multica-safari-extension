// The types that cross between the extension's scripts.

export interface TextRemark {
	kind: "text";
	id: string;
	comment: string;
	quote: string;
	/** Some text on either side of the quote, to find it again after a reload. */
	before: string;
	after: string;
}

/** Its screenshot is read with the `image` request, since it can hold several megabytes. */
export interface AreaRemark {
	kind: "area";
	id: string;
	comment: string;
	/** Where the area was drawn, from the top left of the page. */
	area: Area;
}

export type Remark = TextRemark | AreaRemark;

export interface Target {
	workspaceId: string;
	projectId: string;
	agentId: string;
}

/** Where the page's last send stands. */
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

/** What the extension holds for one page address. */
export interface PageView {
	address: string;
	remarks: Array<Remark>;
	send: SendState;
}

export interface Option {
	id: string;
	name: string;
}

/** A rectangle in CSS pixels. */
export interface Area {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Each request the content script can make, with what it carries and what comes back. */
export interface Requests {
	page: { input: object; output: PageView };
	addText: { input: Omit<TextRemark, "id" | "kind">; output: PageView };
	addArea: { input: Omit<AreaRemark, "id" | "kind"> & { pngBase64: string }; output: PageView };
	editRemark: { input: { id: string; comment: string }; output: PageView };
	deleteRemark: { input: { id: string }; output: PageView };
	/** An area remark's screenshot, as base64. */
	image: { input: { id: string }; output: string };
	/**
	 * Captures an area as base64. It counts from the top left of what's on screen. Hide the interface first.
	 */
	capture: { input: { area: Area; viewportWidth: number }; output: string };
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
	/** An unconfirmed review is sent again to its own target, whatever this one says. */
	send: { input: Target; output: PageView };
	/** Sends an unconfirmed review again. It never starts a new one, even if the review has settled since. */
	retry: { input: object; output: PageView };
	/** Gives up on an unconfirmed review and unlocks its remarks. The agent may then get it twice. */
	startOver: { input: object; output: PageView };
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
