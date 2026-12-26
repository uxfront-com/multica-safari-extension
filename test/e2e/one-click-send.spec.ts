import type { Page } from "@playwright/test";

import { answered } from "../support/fake-multica.js";
import { RECORDS } from "../support/records-5501e4c.js";
import {
	LOCAL,
	chooseWorkspace,
	commentOnText,
	expect,
	reviewOf,
	selectText,
	sendSheet,
	test,
} from "./extension.js";

const send = (page: Page, count = 1) =>
	page.getByRole("button", { exact: true, name: `Send ${count} to Triager` });
const link = (page: Page) => page.getByRole("link", { name: "Open the chat in Multica" });
const agent = (page: Page) => page.getByRole("combobox", { name: "Agent" });

test("the first send on a site asks for all three choices, and sends nothing", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.getByRole("button", { exact: true, name: "Send 1" }).click();
	await expect(page.getByRole("combobox", { name: "Workspace" })).toBeVisible();
	expect(extension.multica.requestsFor("createChat")).toHaveLength(0);
	await page.getByRole("combobox", { name: "Workspace" }).selectOption("Studio");
	await expect(page.getByRole("combobox", { name: "Project" })).toHaveValue("project-1");
	await expect(agent(page)).toHaveValue("agent-1");
	await expect(send(page)).toBeVisible();
});

test.describe("on a site with a remembered target", () => {
	test.beforeEach(async ({ extension, page }) => {
		await page.goto(LOCAL);
		await extension.clickButton();
		await commentOnText(page, "2 for 1", "Wrong price");
		await chooseWorkspace(page, "Studio");
		await expect(send(page)).toBeVisible();
		await page.reload();
		await commentOnText(page, "Sunday", "Which one?");
	});

	test("one click sends one review, and shows the link to it", async ({ extension, page }) => {
		await send(page, 2).click();
		await expect(link(page)).toBeVisible();
		expect(extension.multica.held.size).toBe(1);
		const [review] = extension.multica.held.values();
		expect(review?.content).toContain("Wrong price");
		expect(review?.content).toContain("Which one?");
		await expect(page.getByRole("button", { exact: true, name: "Send" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	});

	test("two quick clicks send one review", async ({ extension, page }) => {
		await send(page, 2).dblclick();
		await expect(link(page)).toBeVisible();
		expect(extension.multica.held.size).toBe(1);
	});

	test("Change opens the three choices, set as they are", async ({ page }) => {
		const change = page.getByRole("button", { exact: true, name: "Change" });
		await change.click();
		await expect(change).toHaveAttribute("aria-expanded", "true");
		await expect(page.getByRole("combobox", { name: "Workspace" })).toHaveValue("workspace-1");
		await expect(page.getByRole("combobox", { name: "Project" })).toHaveValue("project-1");
		await expect(agent(page)).toHaveValue("agent-1");
		await change.click();
		await expect(sendSheet(page)).toHaveCount(0);
	});

	test("an agent that's gone before the page loads opens the choices, and loses nothing", async ({
		extension,
		page,
	}) => {
		extension.multica.isEmpty = true;
		await page.reload();
		await expect(page.locator("button.pin")).toHaveCount(2);
		await page.getByRole("button", { exact: true, name: "Send 2" }).click();
		await expect(sendSheet(page)).toContainText("This workspace has no projects and no agents.");
		expect(extension.multica.requestsFor("createChat")).toHaveLength(0);
		expect((await reviewOf(page)).remarks).toHaveLength(2);
	});

	test("an agent that goes between the load and the click opens the choices, and loses nothing", async ({
		extension,
		page,
	}) => {
		extension.multica.isEmpty = true;
		extension.multica.failures.set("createChat", answered(404));
		await send(page, 2).click();
		await expect(sendSheet(page)).toContainText("Multica answered 404.");
		await expect(sendSheet(page)).toContainText("This workspace has no projects and no agents.");
		await expect(page.getByRole("button", { exact: true, name: "Send 2" })).toBeVisible();
		const { remarks, send: state } = await reviewOf(page);
		expect(remarks).toHaveLength(2);
		expect(state.phase).toBe("refused");
		expect(extension.multica.held.size).toBe(0);
	});

	test("an unsaved comment stops the click, which says why", async ({ extension, page }) => {
		await selectText(page, "#offer", "until");
		await page.keyboard.press("Alt+KeyC");
		await expect(page.getByRole("textbox")).toBeFocused();
		await page.keyboard.type("Half");
		await send(page, 2).click();
		await expect(sendSheet(page)).toContainText(
			"You have a comment open. Save it first if it should be sent.",
		);
		await expect(agent(page)).toHaveValue("agent-1");
		expect(extension.multica.requestsFor("createChat")).toHaveLength(0);
		// The choices say what the click would leave out, so their own button sends.
		await sendSheet(page).getByRole("button", { name: "Send 2 remarks" }).click();
		await expect(link(page)).toBeVisible();
		await expect(page.getByRole("textbox")).toHaveValue("Half");
	});

	test("another window of the site shows the count again once it has the focus", async ({
		page,
	}) => {
		await page.evaluate(async () => {
			const reply = await toBackground<{ remarks: Array<{ id: string }> }>({ type: "review" });
			const id = reply.ok ? reply.value.remarks[0]?.id : undefined;
			await toBackground({ id, type: "deleteRemark" });
		});
		await expect(send(page, 2)).toBeVisible();
		await page.evaluate(() => window.dispatchEvent(new Event("focus")));
		await expect(send(page, 1)).toBeVisible();
	});
});

test.describe("with a choice saved by the version at 5501e4c", () => {
	test.use({ stored: RECORDS });

	test("one click sends one review", async ({ extension, page }) => {
		await page.route("https://docs.example/**", (route) =>
			route.fulfill({ body: "<p>Guide</p>", contentType: "text/html" }),
		);
		await page.goto("https://docs.example/guide");
		await extension.clickButton();
		await page.getByRole("button", { exact: true, name: "Send 1 to Tester" }).click();
		await expect(link(page)).toBeVisible();
		expect(extension.multica.held.size).toBe(1);
		const [review] = extension.multica.held.values();
		expect(review?.attachmentIds).toHaveLength(1);
		expect(review?.content).toContain("Blurry");
	});
});
