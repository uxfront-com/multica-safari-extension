import type { Option, PageView, SendState } from "../shared/messages.js";
import type { Ask } from "./ask.js";
import { reasonOf } from "./ask.js";
import { button, element, refill } from "./dom.js";

interface Actions {
	ask: Ask;
	/** Takes what the page holds after a change. */
	changed: (view: PageView) => void;
	announce: (text: string) => void;
	/** Tells how a send ended when the person has gone on to another page. */
	endedElsewhere: (address: string, text: string) => void;
	/** Whether a comment is open that a send would leave out. */
	hasUnsaved: () => boolean;
}

type Loading = "none" | "workspaces" | "targets" | "done" | { problem: string };

/** Chooses where the page's review goes, sends it, and shows how that went. */
export function createSendPanel({ announce, ask, changed, endedElsewhere, hasUnsaved }: Actions) {
	const workspace = createChoice("Workspace", () => void loadTargets());
	const project = createChoice("Project", render);
	const agent = createChoice("Agent", render);
	const body = element("div", { className: "body", tabIndex: -1 });
	const sheet = element(
		"section",
		{ ariaLabel: "Send", className: "sheet", hidden: true, tabIndex: -1 },
		element("h2", {}, "Send"),
		body,
	);
	let view: PageView = { address: "", remarks: [], send: { phase: "idle" } };
	let loading: Loading = "none";
	/** Counts the loads, so a slow answer can't replace a newer one. */
	let loads = 0;
	/** The addresses of the pages whose review this panel is sending. */
	const pending = new Set<string>();
	let isStartingOver = false;
	/** Why the last request itself failed, which the page's send state doesn't hold. */
	let problem: string | undefined;

	async function load(
		first: "workspaces" | "targets",
		steps: (isCurrent: () => boolean) => Promise<void>,
	) {
		loads += 1;
		const mine = loads;
		loading = first;
		render();
		try {
			await steps(() => mine === loads);
			if (mine === loads) {
				loading = "done";
			}
		} catch (error) {
			if (mine === loads) {
				loading = { problem: reasonOf(error) };
			}
		}
		if (mine === loads) {
			render();
		}
	}

	async function readTargets(isCurrent: () => boolean) {
		const workspaceId = workspace.value();
		if (workspaceId === "") {
			return;
		}
		const targets = await ask("targets", { workspaceId });
		if (isCurrent()) {
			project.fill(targets.projects, targets.selectedProject);
			agent.fill(targets.agents, targets.selectedAgent);
		}
	}

	const loadTargets = () => load("targets", readTargets);

	const loadWorkspaces = () =>
		load("workspaces", async (isCurrent) => {
			const { selected, workspaces } = await ask("workspaces", {});
			if (isCurrent()) {
				workspace.fill(workspaces, selected);
				await readTargets(isCurrent);
			}
		});

	/** Runs a send or a retry, and shows how it ended, unless the person has moved on to another page. */
	async function run(request: () => Promise<PageView>, lockedIds: Array<string>) {
		const { address } = view;
		if (pending.has(address)) {
			return;
		}
		pending.add(address);
		problem = undefined;
		isStartingOver = false;
		changed({ ...view, send: { lockedIds, phase: "sending" } });
		let next: PageView | undefined;
		let failure: string | undefined;
		try {
			next = await request();
		} catch (error) {
			failure = reasonOf(error);
		}
		pending.delete(address);
		if (view.address !== address) {
			const text = next
				? endElsewhere(address, next.send.phase)
				: `It isn't clear how the review of ${address} ended. Go back to that page to see.`;
			if (text !== undefined) {
				endedElsewhere(address, text);
			}
			return;
		}
		problem = failure;
		changed(
			next ?? (await ask("page", {}).catch(() => ({ ...view, send: { phase: "idle" as const } }))),
		);
	}

	function send() {
		const target = {
			agentId: agent.value(),
			projectId: project.value(),
			workspaceId: workspace.value(),
		};
		void run(
			() => ask("send", target),
			view.remarks.map((remark) => remark.id),
		);
	}

	function startOver() {
		isStartingOver = false;
		ask("startOver", {}).then(changed, (error: unknown) => {
			problem = reasonOf(error);
			render();
		});
	}

	function form(): Array<HTMLElement> {
		if (view.remarks.length === 0) {
			return view.send.phase === "sent"
				? []
				: [quiet("There's nothing to send yet. Select some text, or comment on an area.")];
		}
		if (loading === "none" || loading === "workspaces") {
			return [quiet("Loading your workspaces…")];
		}
		if (typeof loading === "object") {
			// Another workspace may still answer.
			return [...(workspace.isEmpty() ? [] : [workspace.element]), alert(loading.problem), again()];
		}
		if (workspace.isEmpty()) {
			return [
				quiet("Your Multica account has no workspaces. Create one in Multica first."),
				again(),
			];
		}
		const fields = [workspace.element];
		if (loading === "targets") {
			return [...fields, quiet("Loading its projects and agents…")];
		}
		if (workspace.value() !== "") {
			const lacking = [
				...(project.isEmpty() ? ["projects"] : []),
				...(agent.isEmpty() ? ["agents"] : []),
			];
			if (lacking.length > 0) {
				return [
					...fields,
					quiet(
						`This workspace has no ${lacking.join(" and no ")}. Add one in Multica, or choose another workspace.`,
					),
					again(),
				];
			}
			fields.push(project.element, agent.element);
		}
		const isChosen = [workspace, project, agent].every((choice) => choice.value() !== "");
		return [
			...fields,
			...(hasUnsaved()
				? [quiet("You have a comment open. Save it first if it should be sent.")]
				: []),
			button(
				{ className: "primary", disabled: !isChosen },
				send,
				`Send ${countOf(view.remarks.length)}`,
			),
		];
	}

	const again = () => button({}, () => void loadWorkspaces(), "Try again");

	function outcome(state: SendState): Array<HTMLElement> {
		switch (state.phase) {
			case "idle":
				return [];
			case "refused":
				return [
					alert(state.reason),
					quiet("Nothing was sent, and your remarks are as you left them."),
				];
			case "sent":
				return sent(state);
			case "sending":
				return [
					element("p", {}, `Sending ${countOf(state.lockedIds.length)}…`),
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
		const { send: state } = view;
		const isSettled = state.phase !== "sending" && state.phase !== "unconfirmed";
		refill(
			body,
			...(problem === undefined ? [] : [alert(problem)]),
			...outcome(state),
			...(isSettled ? form() : []),
		);
	}

	/** Loads the lists when the form needs them, so they're as Multica has them now. */
	function loadIfNeeded() {
		const { phase } = view.send;
		if (
			!sheet.hidden &&
			loading === "none" &&
			view.remarks.length > 0 &&
			phase !== "sending" &&
			phase !== "unconfirmed"
		) {
			void loadWorkspaces();
		}
	}

	return {
		element: sheet,
		/** Whether this panel is sending the page's review, so it gets the end without asking for it. */
		isSending: () => pending.has(view.address),
		/** Shows the panel afresh, with the lists read again. */
		open() {
			loading = "none";
			problem = undefined;
			isStartingOver = false;
			render();
			loadIfNeeded();
		},
		update(next: PageView) {
			const before = view;
			view = next;
			const { phase } = next.send;
			if (next.address !== before.address) {
				problem = undefined;
				isStartingOver = false;
			} else if (phase !== before.send.phase) {
				announce(ANNOUNCEMENTS[phase]);
				isStartingOver = false;
			}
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

/** What a person on another page needs to know about a send, if anything. */
function endElsewhere(address: string, phase: SendState["phase"]): string | undefined {
	switch (phase) {
		case "refused":
			return `The review of ${address} wasn't sent. Go back to that page to see why.`;
		case "unconfirmed":
			return `Multica hasn't confirmed the review of ${address}, so it may have arrived. Go back to that page to retry it.`;
		case "idle":
		case "sending":
		case "sent":
			// It arrived, or someone has since dealt with it in another tab.
			return undefined;
	}
}

function sent({ lostImages, url }: SendState & { phase: "sent" }): Array<HTMLElement> {
	const link = element(
		"a",
		{ href: url, rel: "noopener", target: "_blank" },
		"Open the chat in Multica",
	);
	return [
		element("p", { className: "done" }, "Your review was sent. The agent replies in its chat."),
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

/** A labelled list to choose one option from. */
function createChoice(label: string, choose: () => void) {
	const select = element("select");
	select.addEventListener("change", choose);
	let options: Array<Option> = [];
	return {
		element: element("label", { className: "choice" }, label, select),
		/** Keeps what was chosen here before, then the site's last choice, then an only option. */
		fill(next: Array<Option>, selected: string | undefined) {
			const only = next.length === 1 ? next[0]?.id : undefined;
			const kept = next.find((option) => option.id === select.value)?.id;
			options = next;
			select.replaceChildren(
				element("option", { disabled: true, value: "" }, "Choose one"),
				...next.map(({ id, name }) => element("option", { value: id }, name)),
			);
			select.value = kept ?? selected ?? only ?? "";
		},
		isEmpty: () => options.length === 0,
		value: () => select.value,
	};
}

const countOf = (remarks: number) => (remarks === 1 ? "1 remark" : `${remarks} remarks`);
const quiet = (text: string) => element("p", { className: "quiet" }, text);
const alert = (text: string) => element("p", { className: "problem" }, text);
const row = (...buttons: Array<HTMLElement>) =>
	element("div", { className: "actions" }, ...buttons);
