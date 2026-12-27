import { expect, test } from "vitest";

import { background, DESTINATION, OTHER_PAGE, PAGE, TARGET, TEXT } from "../support/background.js";
import { ANSWER_LOST, answered, STUDIO, UNREACHABLE } from "../support/fake-multica.js";

const SITE = "https://shop.example";
const NAMED = { agentName: "Triager", target: TARGET };

/** A site whose review was sent once, so its target is remembered. */
async function sent() {
	const app = background();
	await app.reviews.addRemark(PAGE, TEXT);
	await app.reviews.send(PAGE, DESTINATION);
	return app;
}

test("a site that never sent has no target, and Multica isn't asked", async () => {
	const { multica, targets } = background();
	expect(await targets.sendTarget(PAGE)).toBeNull();
	expect(multica.requests).toEqual([]);
});

test("the project and the agent are in the list: the target, with the agent's name now", async () => {
	const { multica, store, targets } = await sent();
	await store.saveChoice(SITE, { ...TARGET, agentName: "Old name" });
	expect(await targets.sendTarget(OTHER_PAGE)).toEqual(NAMED);
	multica.failures.set("targets", UNREACHABLE);
	expect(await targets.sendTarget(PAGE)).toEqual(NAMED);
});

test("reads Multica's list each time it's asked", async () => {
	const { multica, targets } = await sent();
	await targets.sendTarget(PAGE);
	await targets.sendTarget(PAGE);
	expect(multica.requestsFor("targets")).toHaveLength(2);
});

test("an agent removed in Multica after a send saved its name: none", async () => {
	const { multica, store, targets } = await sent();
	expect(await store.choice(SITE)).toEqual(DESTINATION);
	multica.isEmpty = true;
	expect(await targets.sendTarget(PAGE)).toBeNull();
});

test.each([
	["project", { ...DESTINATION, projectId: "gone" }],
	["agent", { ...DESTINATION, agentId: "gone" }],
])("the %s is missing: none", async (_, choice) => {
	const { store, targets } = background();
	await store.saveChoice(SITE, choice);
	expect(await targets.sendTarget(PAGE)).toBeNull();
});

test.each([403, 404])("the workspace answers %i: none", async (status) => {
	const { multica, targets } = await sent();
	multica.failures.set("targets", answered(status));
	expect(await targets.sendTarget(PAGE)).toBeNull();
});

test.each([UNREACHABLE, ANSWER_LOST, answered(401), answered(500)])(
	"“$message” with a name saved: the target, with the saved name",
	async (failure) => {
		const { multica, targets } = await sent();
		multica.failures.set("targets", failure);
		expect(await targets.sendTarget(PAGE)).toEqual(NAMED);
	},
);

test("no answer, with no name saved: none, until Multica gives the name", async () => {
	const { multica, store, targets } = background();
	// As the version at `5501e4c` saves it.
	await store.saveChoice(SITE, TARGET);
	multica.failures.set("targets", UNREACHABLE);
	expect(await targets.sendTarget(PAGE)).toBeNull();
	multica.failures.clear();
	expect(await targets.sendTarget(PAGE)).toEqual(NAMED);
	expect(await store.choice(SITE)).toEqual(DESTINATION);
});

test("a slow list doesn't undo a target chosen meanwhile", async () => {
	const { multica, reviews, store, targets } = await sent();
	await store.saveChoice(SITE, { ...TARGET, agentName: "Old name" });
	const release = multica.hold(({ op }) => op === "targets");
	const asked = targets.sendTarget(PAGE);
	await expect.poll(() => multica.requestsFor("targets").length).toBe(1);
	const other = { agentId: "agent-9", agentName: "Other", projectId: "p", workspaceId: STUDIO.id };
	await reviews.addRemark(PAGE, TEXT);
	await reviews.send(PAGE, other);
	release();
	await asked;
	expect(await store.choice(SITE)).toEqual(other);
});
