import type { Option, Requests } from "../shared/messages.js";
import { siteOf } from "./address.js";
import { Failure } from "./failure.js";
import type { CallNative } from "./native.js";
import type { Store } from "./store.js";

/** Lists where a review can go, with the site's last choice selected while it still exists. */
export function createTargets(store: Store, callNative: CallNative) {
	return {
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
