import type { SendState, SiteView } from "../shared/messages.js";
import type { Ask } from "./ask.js";
import { reasonOf } from "./ask.js";
import { createChoices } from "./choices.js";
import { button, element, refill } from "./dom.js";
import { icon } from "./icons.js";
import { alert, quiet } from "./paragraphs.js";

interface Actions {
	ask: Ask;
	/** Takes what the site holds after a change. */
	changed: (view: SiteView) => void;
	announce: (text: string) => void;
	/** Tells how a send ended when the person has closed this panel. */
	endedUnseen: (text: string) => void;
	/** Whether a comment is open that a send would leave out. */
	hasUnsaved: () => boolean;
	/** Where the review goes, or its labels, may have changed. */
	destinationChanged: () => void;
}

/** Chooses where the site's review goes, sends it, and shows how that went. */
export function createSendPanel({
	announce,
	ask,
	changed,
	destinationChanged,
	endedUnseen,
	hasUnsaved,
}: Actions) {
	const body = element("div", { className: "body", tabIndex: -1 });
	const sheet = element(
		"section",
		{ ariaLabel: "Send", className: "sheet", hidden: true, tabIndex: -1 },
		element("h2", {}, "Send"),
		body,
	);
	const sendButton = button({ className: "primary" }, () => {
		choices.saveAgain();
		void send();
	});
	let view: SiteView = { address: "", remarks: [], send: { phase: "idle" }, titles: {} };
	/** Whether this panel is sending the site's review. */
	let isSending = false;
	let isStartingOver = false;
	/** Whether the review was sent since the panel opened, so the next one's choices can wait. */
	let hasJustSent = false;
	/** Why the last request itself failed, which the site's send state doesn't hold. */
	let problem: string | undefined;
	const choices = createChoices({
		ask,
		// A choice that's saved during a send says nothing about that send.
		changed: (next) => changed(isSending ? { ...next, send: view.send } : next),
		render: () => {
			render();
			destinationChanged();
		},
	});

	/** Runs a send or a retry, and shows how it ended. */
	async function run(request: () => Promise<SiteView>, lockedIds: Array<string>) {
		if (isSending) {
			return;
		}
		isSending = true;
		problem = undefined;
		isStartingOver = false;
		changed({ ...view, send: { lockedIds, phase: "sending" } });
		let next: SiteView | undefined;
		try {
			next = await request();
		} catch (error) {
			problem = reasonOf(error);
		}
		isSending = false;
		if (sheet.hidden) {
			const text = next
				? UNSEEN_ENDS[next.send.phase]
				: "It isn't clear how the review ended. Open Change to see.";
			if (text !== undefined) {
				endedUnseen(text);
			}
		}
		if (next?.send.phase !== "sent") {
			// Its agent or a label may be gone, or another tab may have chosen others.
			choices.reset();
			void choices.readTarget();
		}
		changed(
			next ??
				(await ask("review", {}).catch(() => ({ ...view, send: { phase: "idle" as const } }))),
		);
	}

	const send = () =>
		run(
			async () => {
				// A choice that's still being saved would be missing from this review, and stay for the next.
				await choices.settled();
				const destination = choices.destination();
				if (!destination) {
					throw new Error("Choose where the review goes first.");
				}
				const { agentName, labels, target } = destination;
				return ask("send", { ...target, agentName, labelIds: labels.map(({ id }) => id) });
			},
			view.remarks.map((remark) => remark.id),
		);

	function startOver() {
		isStartingOver = false;
		ask("startOver", {}).then(changed, (error: unknown) => {
			problem = reasonOf(error);
			render();
		});
	}

	function form(): Array<HTMLElement> {
		const count = view.remarks.length;
		if (count === 0 && hasJustSent) {
			return [];
		}
		const elsewhere = view.remarks.filter(({ address }) => address !== view.address).length;
		sendButton.textContent = `Send ${countOf(count)}`;
		sendButton.disabled = !choices.isWhole();
		return [
			...(count === 0 && view.send.phase !== "sent"
				? [quiet("There's nothing to send yet. Choose “Comment”, then click anything on the page.")]
				: []),
			...choices.fields(),
			...(elsewhere > 0
				? [
						quiet(
							elsewhere === 1
								? "1 of these remarks is on another page of this site."
								: `${elsewhere} of these remarks are on other pages of this site.`,
						),
					]
				: []),
			...(hasUnsaved()
				? [quiet("You have a comment open. Save it first if it should be sent.")]
				: []),
			...(count > 0 && choices.isListed() ? [sendButton] : []),
		];
	}

	function outcome(state: SendState): Array<HTMLElement> {
		switch (state.phase) {
			case "idle":
				return [];
			case "refused":
				return [
					alert(state.reason),
					quiet("These remarks weren't sent, and they're as you left them."),
				];
			case "sent":
				return sent(state);
			case "sending":
				return [
					element("p", { className: "progress" }, `Sending ${countOf(state.lockedIds.length)}…`),
					quiet("You can keep reviewing. New remarks go in your next review."),
				];
			case "unconfirmed":
				return unconfirmed(state);
		}
	}

	function unconfirmed({ lockedIds, reason }: SendState & { phase: "unconfirmed" }) {
		const locked = view.remarks.filter((remark) => lockedIds.includes(remark.id));
		return [
			alert(reason),
			element(
				"p",
				{},
				"The review may have arrived, so its remarks are locked. Retry sends the same review, and Multica keeps it only once.",
			),
			element(
				"ul",
				{ ariaLabel: "Locked remarks", className: "locked" },
				...locked.map((remark) => element("li", {}, remark.comment)),
			),
			...(isStartingOver
				? [
						alert("If the review did arrive, the agent gets these remarks twice."),
						row(
							button({ className: "danger" }, startOver, "Unlock the remarks"),
							button({}, () => setStartingOver(false), "Keep them locked"),
						),
					]
				: [
						row(
							button(
								{ className: "primary" },
								() => void run(() => ask("retry", {}), lockedIds),
								"Retry",
							),
							button({}, () => setStartingOver(true), "Start over"),
						),
					]),
		];
	}

	function setStartingOver(next: boolean) {
		isStartingOver = next;
		render();
	}

	function render() {
		refill(
			body,
			...(problem === undefined ? [] : [alert(problem)]),
			...outcome(view.send),
			...(isSettled() ? form() : []),
		);
	}

	const isSettled = () => view.send.phase !== "sending" && view.send.phase !== "unconfirmed";

	/** Loads the lists when the form needs them, so they're as Multica has them now. */
	function loadIfNeeded() {
		const isFormShown = isSettled() && (view.remarks.length > 0 || !hasJustSent);
		if (!sheet.hidden && choices.needsLoad() && isFormShown) {
			void choices.load();
		}
	}

	return {
		/** Whether one click sends the review to where the button says. */
		canSend: () =>
			isSettled() &&
			view.remarks.length > 0 &&
			choices.destination() !== undefined &&
			!hasUnsaved(),
		destination: () => choices.destination(),
		element: sheet,
		/** Whether this panel is sending the site's review, so it gets the end without asking for it. */
		isSending: () => isSending,
		/** Shows the panel afresh, with the lists read again. */
		open() {
			choices.reset();
			problem = undefined;
			isStartingOver = false;
			hasJustSent = false;
			render();
			loadIfNeeded();
			void choices.readTarget();
		},
		readTarget: () => void choices.readTarget(),
		send() {
			void send();
		},
		update(next: SiteView) {
			const before = view;
			view = next;
			const { phase } = next.send;
			if (phase !== before.send.phase) {
				announce(ANNOUNCEMENTS[phase]);
				isStartingOver = false;
				hasJustSent = phase === "sent" && before.send.phase === "sending";
			}
			choices.update(next);
			render();
			loadIfNeeded();
		},
	};
}

const ANNOUNCEMENTS: Record<SendState["phase"], string> = {
	idle: "",
	refused: "The review wasn't sent",
	sending: "Sending the review",
	sent: "The review was sent",
	unconfirmed: "Multica hasn't confirmed the review",
};

/** What a person who closed the panel needs to know about how a send ended, if anything. */
const UNSEEN_ENDS: Partial<Record<SendState["phase"], string>> = {
	refused: "Your review wasn't sent. Open Change to see why.",
	unconfirmed:
		"Multica hasn't confirmed your review, so it may have arrived. Open Change to retry it.",
};

function sent({ lostImages, url }: SendState & { phase: "sent" }): Array<HTMLElement> {
	const link = element(
		"a",
		{ href: url, rel: "noopener", tabIndex: 0, target: "_blank" },
		"Open the chat in Multica",
	);
	return [
		element(
			"p",
			{ className: "done" },
			icon("check"),
			element("span", {}, "Your review was sent. The agent replies in its chat."),
		),
		element("p", {}, link),
		...(lostImages > 0
			? [
					alert(
						`Multica left ${lostImages === 1 ? "1 screenshot" : `${lostImages} screenshots`} off the message, so the agent can't see ${lostImages === 1 ? "it" : "them"}.`,
					),
				]
			: []),
	];
}

const countOf = (remarks: number) => (remarks === 1 ? "1 remark" : `${remarks} remarks`);
const row = (...buttons: Array<HTMLElement>) =>
	element("div", { className: "actions" }, ...buttons);
