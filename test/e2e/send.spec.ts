import type { Page } from "@playwright/test";

import { answered, UNREACHABLE } from "../support/fake-multica.js";
import { commentOnArea, commentOnText, expect, LOCAL, test } from "./extension.js";
import { showsMark } from "./pixels.js";

const panel = (page: Page) => page.getByRole("region", { name: "Send" });
const link = (page: Page) => panel(page).getByRole("link", { name: "Open the chat in Multica" });

test.beforeEach(async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await page.getByRole("combobox", { name: "Workspace" }).selectOption("Studio");
	await expect(page.getByRole("combobox", { name: "Agent" })).toHaveValue("agent-1");
});

test("shows a link to the result, and empties the list", async ({ extension, page }) => {
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(link(page)).toHaveAttribute(
		"href",
		"https://app.example/studio/chat?session=chat-1",
	);
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	await expect(page.getByRole("status")).toHaveText("The review was sent");
	expect([...extension.multica.held.values()][0]?.content).toContain("Wrong price");
});

for (const failure of [UNREACHABLE, answered(401), answered(403)]) {
	test(`shows “${failure.message}”, keeps the remarks, and a second try sends them`, async ({
		extension,
		page,
	}) => {
		extension.multica.failures.set("createChat", failure);
		await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
		await expect(panel(page)).toContainText(failure.message);
		await expect(page.getByRole("button", { name: "Remarks 1" })).toBeVisible();
		extension.multica.failures.clear();
		await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
		await expect(link(page)).toBeVisible();
	});
}

test("locks an unconfirmed review, and Retry sends the same one", async ({ extension, page }) => {
	extension.multica.losesAnswer = true;
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(panel(page)).toContainText("Multica didn't answer in time.");
	await expect(panel(page).getByRole("list", { name: "Locked remarks" })).toHaveText("Wrong price");
	expect(await showsMark(page)).toBe(true);

	await commentOnText(page, "Sunday", "Which one?");
	await page.reload();
	await page.getByRole("button", { name: "Remarks 2" }).click();
	await expect(page.getByRole("button", { name: "Edit remark 1" })).toBeDisabled();
	await expect(page.getByRole("button", { name: "Delete remark 1" })).toBeDisabled();
	await expect(page.getByRole("button", { name: "Edit remark 2" })).toBeEnabled();

	await page.getByRole("button", { name: "Send", exact: true }).click();
	await panel(page).getByRole("button", { name: "Retry" }).click();
	await expect(link(page)).toBeVisible();
	await expect(panel(page).getByRole("button", { name: "Send 1 remark" })).toBeEnabled();
	expect(extension.multica.held.size).toBe(1);
	expect([...extension.multica.held.values()][0]?.content).not.toContain("Which one?");
});

test("Start over warns first, then unlocks the remarks", async ({ extension, page }) => {
	extension.multica.losesAnswer = true;
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await panel(page).getByRole("button", { name: "Start over" }).click();
	await expect(panel(page)).toContainText("the agent gets these remarks twice");
	await panel(page).getByRole("button", { name: "Keep them locked" }).click();
	await expect(panel(page).getByRole("button", { name: "Retry" })).toBeVisible();
	await panel(page).getByRole("button", { name: "Start over" }).click();
	await panel(page).getByRole("button", { name: "Unlock the remarks" }).click();
	await expect(panel(page).getByRole("button", { name: "Send 1 remark" })).toBeEnabled();
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await expect(page.getByRole("button", { name: "Edit remark 1" })).toBeEnabled();
});

test("locks the remarks while it sends, also after a reload, then shows the end", async ({
	extension,
	page,
}) => {
	const release = extension.multica.hold(({ op }) => op === "createChat");
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(panel(page)).toContainText("Sending 1 remark…");
	await expect(panel(page).getByRole("button")).toHaveCount(0);
	expect(await showsMark(page)).toBe(true);
	await expect.poll(() => extension.multica.requestsFor("createChat")).toHaveLength(1);

	await page.reload();
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await expect(page.getByRole("button", { name: "Edit remark 1" })).toBeDisabled();
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await expect(panel(page)).toContainText("Sending 1 remark…");
	release();
	await expect(link(page)).toBeVisible();
});

test("keeps the marks painted through a refusal and the next send", async ({ extension, page }) => {
	await page.evaluate(() => getSelection()?.removeAllRanges());
	await commentOnArea(page, { height: 60, width: 90, x: 30, y: 200 }, "Too empty");
	await page.evaluate(() => {
		Object.assign(globalThis, { first: [...(CSS.highlights.get("multica-review") ?? [])][0] });
	});
	extension.multica.failures.set("createChat", UNREACHABLE);
	await panel(page).getByRole("button", { name: "Send 2 remarks" }).click();
	await expect(panel(page)).toContainText("Nothing was sent");
	expect(await showsMark(page)).toBe(true);
	extension.multica.failures.clear();
	const release = extension.multica.hold(({ op }) => op === "createChat");
	await panel(page).getByRole("button", { name: "Send 2 remarks" }).click();
	await expect(panel(page)).toContainText("Sending 2 remarks…");
	expect(await showsMark(page)).toBe(true);
	// A mark that's replaced can flicker, which a screenshot sees only sometimes.
	expect(await page.evaluate("CSS.highlights.get('multica-review').has(first)")).toBe(true);
	release();
	await expect(link(page)).toBeVisible();
});

test("says when Multica left a screenshot off", async ({ extension, page }) => {
	extension.multica.dropsAttachments = true;
	await commentOnArea(page, { height: 60, width: 90, x: 30, y: 200 }, "Too empty");
	await panel(page).getByRole("button", { name: "Send 2 remarks" }).click();
	await expect(panel(page)).toContainText("Multica left 1 screenshot off the message");
});

test("says so when a comment that isn't saved would be left out", async ({ page }) => {
	await page.locator("#offer").dblclick({ position: { x: 5, y: 5 } });
	await page.keyboard.press("Alt+KeyC");
	await page.keyboard.type("Half");
	await expect(panel(page)).toContainText("You have a comment open.");
	await page.keyboard.press("Escape");
	await expect(panel(page)).not.toContainText("You have a comment open.");
});

test("a page's script can't press Send", async ({ extension, page }) => {
	const send = panel(page).getByRole("button", { name: "Send 1 remark" });
	await send.evaluate((button: HTMLButtonElement) => {
		button.click();
		button.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
		button.focus();
		for (const type of ["keydown", "keyup"]) {
			button.dispatchEvent(
				new KeyboardEvent(type, { bubbles: true, composed: true, key: "Enter" }),
			);
		}
	});
	await page.waitForTimeout(200);
	expect(extension.multica.requestsFor("createChat")).toEqual([]);
	await send.click();
	await expect(link(page)).toBeVisible();
});

test("two quick clicks send one review", async ({ extension, page }) => {
	await panel(page).getByRole("button", { name: "Send 1 remark" }).dblclick();
	await expect(link(page)).toBeVisible();
	expect(extension.multica.held.size).toBe(1);
});
