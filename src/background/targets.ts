import type { Option, Requests } from "../shared/messages.js";
import { siteOf } from "./address.js";
import { Failure } from "./failure.js";
import type { CallNative } from "./native.js";
import type { Store } from "./store.js";

/** Multica gives these for a workspace that's gone, or that the person has left. */
const WORKSPACE_GONE = new Set([403, 404]);

/** Lists where a review can go, with the site's last choice selected while it still exists. */
export function createTargets(store: Store, callNative: CallNative) {
	return {
		/** The site's last target, unless its project or agent is gone or it can't be named. */
		async sendTarget(address: string): Promise<Requests["sendTarget"]["output"]> {
			const site = siteOf(address);
			const choice = await store.choice(site);
			if (!choice) {
				return null;
			}
			const { agentId, agentName, projectId, workspaceId } = choice;
			const target = { agentId, projectId, workspaceId };
			const reply = await callNative("targets", { workspaceId });
			if (!reply.ok) {
				const isGone = reply.status !== undefined && WORKSPACE_GONE.has(reply.status);
				return isGone || agentName === undefined ? null : { agentName, target };
			}
			const agent = reply.value.agents.find(({ id }) => id === agentId);
			if (!agent || !reply.value.projects.some(({ id }) => id === projectId)) {
				return null;
			}
			await store.exclusive(site, async () => {
				// A send may have chosen another agent since.
				const latest = await store.choice(site);
				if (latest?.agentId === agentId && latest.agentName !== agent.name) {
					await store.saveChoice(site, { ...latest, agentName: agent.name });
				}
			});
			return { agentName: agent.name, target };
		},

		async targets(address: string, workspaceId: string): Promise<Requests["targets"]["output"]> {
			const reply = await callNative("targets", { workspaceId });
			if (!reply.ok) {
				throw new Failure(reply.code, reply.message);
			}
			const { agents, projects } = reply.value;
			// Ids are unique across workspaces, so another workspace's choice is never in these lists.
			const choice = await store.choice(siteOf(address));
			return {
				agents,
				projects,
				selectedAgent: existing(agents, choice?.agentId),
				selectedProject: existing(projects, choice?.projectId),
			};
		},

		async workspaces(address: string): Promise<Requests["workspaces"]["output"]> {
			const reply = await callNative("workspaces", {});
			if (!reply.ok) {
				throw new Failure(reply.code, reply.message);
			}
			const choice = await store.choice(siteOf(address));
			return {
				selected: existing(reply.value, choice?.workspaceId),
				workspaces: reply.value,
			};
		},
	};
}

function existing(options: ReadonlyArray<Option>, id: string | undefined): string | undefined {
	return options.some((option) => option.id === id) ? id : undefined;
}
