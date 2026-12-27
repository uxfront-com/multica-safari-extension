import type { Label, Option, SiteView, Target } from "../shared/messages.js";
import type { Ask } from "./ask.js";
import { reasonOf } from "./ask.js";
import { button, element } from "./dom.js";
import { createLabelList } from "./labels.js";
import { alert, quiet } from "./paragraphs.js";

/** Where one click sends the review, and the labels it asks for. */
export interface Destination {
	agentName: string;
	labels: Array<Label>;
	target: Target;
}

interface Actions {
	ask: Ask;
	/** Takes what the site holds after a change. */
	changed: (view: SiteView) => void;
	/** Something these choices show has changed. */
	render: () => void;
}

type Loading = "none" | "workspaces" | "targets" | "done" | { problem: string };

/** The workspace, project, agent and labels of the site's next review. They're saved together once all are set. */
export function createChoices({ ask, changed, render }: Actions) {
	const workspace = createChoice("Workspace", pickWorkspace);
	const project = createChoice("Project", save);
	const agent = createChoice("Agent", save);
	const labels = createLabelList({ changed: save, readAgain: () => void loadLabels() });
	const again = button({}, () => void load(), "Try again");
	let loading: Loading = "none";
	/** Counts the loads, so a slow answer can't replace a newer one. */
	let loads = 0;
	let labelLoads = 0;
	/** The site's saved target, once Multica has named it. */
	let saved: Omit<Destination, "labels"> | undefined;
	/** Counts the reads of the saved target, for the same reason. */
	let reads = 0;
	let savedLabels: Array<Label> = [];
	/** The workspace that the saved labels belong to. */
	let savedWorkspaceId: string | undefined;
	/** The workspace whose labels are listed. */
	let listedWorkspaceId: string | undefined;
	/** The choice that's being saved. */
	let pending: Destination | undefined;
	/** Ends with the last choice that was made. */
	let saving: Promise<unknown> = Promise.resolve();
	/** Why the last choice couldn't be saved. */
	let problem: string | undefined;

	function chosenTarget(): Target | undefined {
		const target = {
			agentId: agent.value(),
			projectId: project.value(),
			workspaceId: workspace.value(),
		};
		return Object.values(target).every((id) => id !== "") ? target : undefined;
	}

	/** Saves the choice as soon as it's whole. Until then, the one before stays. */
	function save() {
		const target = chosenTarget();
		problem = undefined;
		if (target) {
			const mine = { agentName: agent.name(), labels: labels.chosen(), target };
			pending = mine;
			// What's being read is about the choice before this one.
			reads += 1;
			const labelIds = mine.labels.map(({ id }) => id);
			const request = ask("choose", { ...target, agentName: mine.agentName, labelIds });
			saving = request.then(
				(view) => {
					const { agentName, target: workspaceTarget } = mine;
					saved = { agentName, target: workspaceTarget };
					savedLabels = view.labels ?? [];
					savedWorkspaceId = target.workspaceId;
					if (pending === mine) {
						pending = undefined;
					}
					changed(view);
				},
				(error: unknown) => {
					if (pending === mine) {
						pending = undefined;
						problem = reasonOf(error);
						// Only a send that was waiting for this one stops.
						saving = Promise.resolve();
						showSavedLabels();
						render();
					}
					throw error;
				},
			);
			saving.catch(() => {
				// It's told above, and to a send that waits for it.
			});
		}
		render();
	}

	/** Shows the labels that are saved, unless another workspace is being chosen. */
	function showSavedLabels() {
		if (!pending && savedWorkspaceId !== undefined && workspace.value() === savedWorkspaceId) {
			labels.setChosen(savedLabels);
		}
	}

	async function run(
		first: "workspaces" | "targets",
		steps: (isLast: () => boolean) => Promise<void>,
	) {
		loads += 1;
		const mine = loads;
		const isLast = () => mine === loads;
		loading = first;
		render();
		try {
			await steps(isLast);
			if (isLast()) {
				loading = "done";
			}
		} catch (error) {
			if (isLast()) {
				loading = { problem: reasonOf(error) };
			}
		}
		if (!isLast()) {
			return;
		}
		const target = chosenTarget();
		if (loading === "done" && target && !isSaved(target)) {
			save();
		} else {
			render();
		}
	}

	async function readTargets(isLast: () => boolean) {
		const workspaceId = workspace.value();
		if (workspaceId === "") {
			return;
		}
		const targets = await ask("targets", { workspaceId });
		if (isLast()) {
			project.fill(targets.projects, targets.selectedProject);
			agent.fill(targets.agents, targets.selectedAgent);
		}
	}

	/** Reads every list again, so they're as Multica has them now. */
	const load = () =>
		run("workspaces", async (isLast) => {
			// Before a choice is saved, the lists would come with the one before it.
			await saving.catch(() => {});
			const { selected, workspaces } = await ask("workspaces", {});
			if (!isLast()) {
				return;
			}
			const isFresh = workspace.value() === "";
			workspace.fill(workspaces, selected);
			if (isFresh) {
				savedWorkspaceId = selected;
				labels.setChosen(workspace.value() === selected ? savedLabels : []);
			}
			void loadLabels();
			await readTargets(isLast);
		});

	async function loadLabels() {
		const workspaceId = workspace.value();
		labelLoads += 1;
		const mine = labelLoads;
		if (workspaceId === "") {
			return;
		}
		if (workspaceId !== listedWorkspaceId) {
			labels.setKnown("loading");
		}
		const known = await ask("labels", { workspaceId }).then(
			(all) => ({ labels: all }),
			(error: unknown) => ({ problem: reasonOf(error) }),
		);
		if (mine === labelLoads) {
			listedWorkspaceId = "labels" in known ? workspaceId : undefined;
			labels.setKnown(known);
		}
	}

	/** Another workspace starts with no labels, and the first one doesn't bring its own back. */
	function pickWorkspace() {
		problem = undefined;
		labels.setChosen([]);
		savedWorkspaceId = undefined;
		void loadLabels();
		void run("targets", readTargets);
	}

	const isSaved = (target: Target) =>
		!pending && saved !== undefined && isSameTarget(saved.target, target);

	function fields(): Array<HTMLElement> {
		if (loading === "none" || loading === "workspaces") {
			return [quiet("Loading your workspaces…")];
		}
		if (typeof loading === "object") {
			// Another workspace may still answer.
			return [...(workspace.isEmpty() ? [] : [workspace.element]), alert(loading.problem), again];
		}
		if (workspace.isEmpty()) {
			return [quiet("Your Multica account has no workspaces. Create one in Multica first."), again];
		}
		if (loading === "targets") {
			return [workspace.element, quiet("Loading its projects and agents…")];
		}
		if (workspace.value() === "") {
			return [workspace.element];
		}
		const lacking = [
			...(project.isEmpty() ? ["projects"] : []),
			...(agent.isEmpty() ? ["agents"] : []),
		];
		if (lacking.length > 0) {
			return [
				workspace.element,
				quiet(
					`This workspace has no ${lacking.join(" and no ")}. Add one in Multica, or choose another workspace.`,
				),
				again,
			];
		}
		return [
			workspace.element,
			project.element,
			agent.element,
			labels.element,
			...(problem === undefined ? [] : [alert(problem)]),
		];
	}

	return {
		/** What a click on Send does now. The choice that's being saved counts, since the send waits for it. */
		destination: (): Destination | undefined =>
			pending ?? (saved && { ...saved, labels: savedLabels }),
		fields,
		/** Whether the lists that lead to a send are shown. */
		isListed: () =>
			loading === "done" &&
			!workspace.isEmpty() &&
			(workspace.value() === "" || !(project.isEmpty() || agent.isEmpty())),
		/** Whether the lists are read, and each of the three is set. */
		isWhole: () => loading === "done" && chosenTarget() !== undefined,
		load,
		needsLoad: () => loading === "none",
		/** Reads from Multica where the site's review goes, and whether that's still there. */
		async readTarget() {
			reads += 1;
			const mine = reads;
			// Without an answer, the choices ask again and say why.
			const answer = await ask("sendTarget", {}).catch(() => null);
			if (mine === reads) {
				saved = answer ?? undefined;
				render();
			}
		},
		/** Forgets the lists, and what was chosen in them and not saved. */
		reset() {
			loads += 1;
			loading = "none";
			problem = undefined;
			workspace.clear();
			project.clear();
			agent.clear();
		},
		/** Saves what's chosen here, if that failed before. */
		saveAgain() {
			const target = chosenTarget();
			if (target && !pending && !isSaved(target)) {
				save();
			}
		},
		/** Waits until the last choice is saved. */
		settled: () => saving,
		/** Takes what the site holds now. */
		update({ labels: next = [] }: SiteView) {
			const isElsewhere = !pending && next.length > 0 && !isSameLabels(next, savedLabels);
			savedLabels = next;
			showSavedLabels();
			if (isElsewhere && saved) {
				// Another tab chose them, maybe with another agent.
				saved = undefined;
				void this.readTarget();
			}
		},
	};
}

/** A labelled list to choose one option from. */
function createChoice(label: string, choose: () => void) {
	const select = element("select");
	select.addEventListener("change", choose);
	let options: Array<Option> = [];
	return {
		clear() {
			options = [];
			select.replaceChildren();
		},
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
		name: () => options.find(({ id }) => id === select.value)?.name ?? "",
		value: () => select.value,
	};
}

const isSameTarget = (one: Target, other: Target) =>
	one.workspaceId === other.workspaceId &&
	one.projectId === other.projectId &&
	one.agentId === other.agentId;

const isSameLabels = (some: Array<Label>, others: Array<Label>) =>
	some.length === others.length && some.every(({ id }) => others.some((label) => label.id === id));
