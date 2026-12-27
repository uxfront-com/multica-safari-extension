import type { Label } from "../shared/messages.js";
import { Failure } from "./failure.js";
import type { CallNative } from "./native.js";

/** Lists the labels a review can ask for in a workspace. */
export async function readLabels(
	callNative: CallNative,
	workspaceId: string,
): Promise<Array<Label>> {
	const reply = await callNative("labels", { workspaceId });
	if (!reply.ok) {
		throw new Failure(reply.code, reply.message);
	}
	return reply.value;
}

/** The chosen labels as Multica has them now. It fails when one is gone, or when they can't be read. */
export async function currentLabels(
	callNative: CallNative,
	workspaceId: string,
	chosen: ReadonlyArray<Label>,
): Promise<Array<Label>> {
	if (chosen.length === 0) {
		return [];
	}
	const byId = labelsById(await readLabels(callNative, workspaceId));
	return chosen.map(({ id, name }) => {
		const label = byId.get(id);
		if (!label) {
			throw new Failure(
				"label_gone",
				`The label “${name}” is no longer in Multica. Take it off, then send again.`,
			);
		}
		return label;
	});
}

/**
 * Finds labels by their ids, for a choice. One that was already chosen can stay when it's gone from Multica, or
 * when the list can't be read, so the others can still be taken off one by one.
 */
export async function labelsToChoose(
	callNative: CallNative,
	workspaceId: string,
	ids: ReadonlyArray<string>,
): Promise<(alreadyChosen: ReadonlyArray<Label>) => Array<Label>> {
	const reply = ids.length > 0 ? await callNative("labels", { workspaceId }) : undefined;
	return (alreadyChosen) => {
		const byId = labelsById([...alreadyChosen, ...(reply?.ok ? reply.value : [])]);
		return [...new Set(ids)].map((id) => {
			const label = byId.get(id);
			if (label) {
				return label;
			}
			throw reply && !reply.ok
				? new Failure(reply.code, reply.message)
				: new Failure("label_not_found", "This label isn't in the workspace any more.");
		});
	};
}

const labelsById = (labels: ReadonlyArray<Label>) =>
	new Map(labels.map((label) => [label.id, label]));
