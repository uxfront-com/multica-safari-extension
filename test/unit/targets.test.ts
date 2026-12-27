import { expect, test } from "vitest";

import { background, DESTINATION, OTHER_PAGE, PAGE, TARGET, TEXT } from "../support/background.js";
import { LAB, STUDIO, UNREACHABLE } from "../support/fake-multica.js";

const OTHER_SITE = "https://docs.example/";

async function sent() {
	const app = background();
	await app.reviews.addRemark(PAGE, TEXT);
	await app.reviews.send(PAGE, DESTINATION);
	return app;
}

test("two pages of one site share the last choice", async () => {
	const { targets } = await sent();
	for (const page of [PAGE, OTHER_PAGE]) {
		const { selected } = await targets.workspaces(page);
		const lists = await targets.targets(page, STUDIO.id);
		expect(selected).toBe(TARGET.workspaceId);
		expect(lists).toMatchObject({
			selectedAgent: TARGET.agentId,
			selectedProject: TARGET.projectId,
		});
	}
});

test("a second site keeps its own choice", async () => {
	const { reviews, targets } = await sent();
	const before = await targets.workspaces(OTHER_SITE);
	expect(before.selected).toBeUndefined();

	await reviews.addRemark(OTHER_SITE, TEXT);
	await reviews.send(OTHER_SITE, {
		agentId: "agent-2",
		agentName: "Tester",
		projectId: "project-2",
		workspaceId: LAB.id,
	});
	expect((await targets.workspaces(OTHER_SITE)).selected).toBe(LAB.id);
	expect((await targets.workspaces(PAGE)).selected).toBe(STUDIO.id);
});

test("a choice that no longer exists isn't selected", async () => {
	const { store, targets } = background();
	await store.saveChoice("https://shop.example", { ...TARGET, agentId: "gone" });
	const lists = await targets.targets(PAGE, STUDIO.id);
	expect(lists.selectedProject).toBe(TARGET.projectId);
	expect(lists.selectedAgent).toBeUndefined();

	await store.saveChoice("https://shop.example", { ...TARGET, workspaceId: "gone" });
	expect((await targets.workspaces(PAGE)).selected).toBeUndefined();
});

test("another workspace starts with nothing selected", async () => {
	const { targets } = await sent();
	const lists = await targets.targets(PAGE, LAB.id);
	expect(lists.projects).toEqual(LAB.projects);
	expect(lists.selectedProject).toBeUndefined();
	expect(lists.selectedAgent).toBeUndefined();
});

test("gives the reason when the lists can't be read", async () => {
	const { multica, targets } = background();
	multica.failures.set("workspaces", UNREACHABLE);
	multica.failures.set("targets", UNREACHABLE);
	await expect(targets.workspaces(PAGE)).rejects.toThrow("can't be reached");
	await expect(targets.targets(PAGE, STUDIO.id)).rejects.toThrow("can't be reached");
});
