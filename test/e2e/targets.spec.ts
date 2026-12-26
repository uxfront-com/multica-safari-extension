import { answered, LAB, STUDIO } from "../support/fake-multica.js";
import { LOCAL, SECURE, commentOnText, expect, serveSecurely, test } from "./extension.js";

const REFUSED = "Sign in to the Multica app on this Mac, then try again.";

test.beforeEach(async ({ extension, page }) => {
	await serveSecurely(page);
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
});

test("lists the workspaces, then each one's own projects and agents", async ({
	extension,
	page,
}) => {
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	const workspace = page.getByRole("combobox", { name: "Workspace" });
	await expect(workspace.getByRole("option")).toHaveText(["Choose one", "Studio", "Lab"]);
	await expect(page.getByRole("combobox", { name: "Project" })).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Send 1 remark" })).toBeDisabled();

	for (const { agents, id, projects } of [STUDIO, LAB]) {
		await workspace.selectOption(id);
		await expect(page.getByRole("combobox", { name: "Project" }).getByRole("option")).toHaveText([
			"Choose one",
			...projects.map(({ name }) => name),
		]);
		await expect(page.getByRole("combobox", { name: "Agent" }).getByRole("option")).toHaveText([
			"Choose one",
			...agents.map(({ name }) => name),
		]);
	}
	expect(extension.multica.requestsFor("targets").map((it) => it.workspaceId)).toEqual([
		"workspace-1",
		"workspace-2",
	]);
});

test("preselects the site's last choice, and another site has none", async ({
	extension,
	page,
}) => {
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	await page.getByRole("combobox", { name: "Workspace" }).selectOption("Lab");
	await page.getByRole("button", { name: "Send 1 remark" }).click();
	await expect(page.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();

	await page.reload();
	await commentOnText(page, "Sunday", "Which one?");
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveValue("workspace-2");
	await expect(page.getByRole("combobox", { name: "Project" })).toHaveValue("project-2");
	await expect(page.getByRole("combobox", { name: "Agent" })).toHaveValue("agent-2");

	await page.goto(SECURE);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveValue("");
});

test("says how to sign in, and reads the lists again on request", async ({ extension, page }) => {
	extension.multica.failures.set("workspaces", {
		code: "not_signed_in",
		delivery: "refused",
		message: REFUSED,
		ok: false,
	});
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	const panel = page.getByRole("region", { name: "Send" });
	await expect(panel).toContainText(REFUSED);
	extension.multica.failures.clear();
	await panel.getByRole("button", { name: "Try again" }).click();
	await expect(page.getByRole("combobox", { name: "Workspace" })).toBeVisible();
});

test("shows that it's loading, and what a workspace lacks", async ({ extension, page }) => {
	const release = extension.multica.hold(() => true);
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	const panel = page.getByRole("region", { name: "Send" });
	await expect(panel).toContainText("Loading your workspaces…");
	await expect.poll(() => extension.multica.requestsFor("workspaces")).toHaveLength(1);
	release();

	extension.multica.failures.set("targets", answered(500));
	await page.getByRole("combobox", { name: "Workspace" }).selectOption("Studio");
	await expect(panel).toContainText("Multica answered 500.");
	extension.multica.failures.clear();
	extension.multica.isEmpty = true;
	await panel.getByRole("button", { name: "Try again" }).click();
	await expect(panel).toContainText("This workspace has no projects and no agents.");
});

test("another workspace can be chosen when one's lists are refused, also after a reload", async ({
	extension,
	page,
}) => {
	const workspace = page.getByRole("combobox", { name: "Workspace" });
	const openPanel = () => page.getByRole("button", { exact: true, name: "Change" }).click();
	await openPanel();
	await workspace.selectOption("Lab");
	await page.getByRole("button", { name: "Send 1 remark" }).click();
	await expect(page.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();
	await commentOnText(page, "Sunday", "Which one?");

	extension.multica.failures.set("targets", answered(403));
	await page.reload();
	await openPanel();
	await expect(page.getByRole("region", { name: "Send" })).toContainText("Multica answered 403.");
	await expect(workspace).toHaveValue("workspace-2");
	await expect(page.getByRole("button", { name: "Send 1 remark" })).toHaveCount(0);
	extension.multica.failures.clear();
	await workspace.selectOption("Studio");
	await page.getByRole("button", { name: "Send 1 remark" }).click();
	await expect(page.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();
	expect(extension.multica.requestsFor("createChat").at(-1)?.workspaceId).toBe("workspace-1");
});

test("a slow answer for one workspace never fills in for another", async ({ extension, page }) => {
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	const release = extension.multica.hold(
		(request) => "workspaceId" in request && request.workspaceId === "workspace-1",
	);
	const workspace = page.getByRole("combobox", { name: "Workspace" });
	await workspace.selectOption("Studio");
	await expect.poll(() => extension.multica.requestsFor("targets")).toHaveLength(1);
	await workspace.selectOption("Lab");
	await expect(page.getByRole("combobox", { name: "Project" })).toHaveValue("project-2");
	release();
	await page.waitForTimeout(200);
	await expect(page.getByRole("combobox", { name: "Project" })).toHaveValue("project-2");
});
