import type { Page } from "@playwright/test";

import type { PageView } from "../../src/shared/messages.js";
import { answered, UNREACHABLE } from "../support/fake-multica.js";
import {
	commentOnArea,
	commentOnText,
	drawArea,
	expect,
	interceptAnswers,
	LOCAL,
	selectText,
	test,
} from "./extension.js";
import { showsMark } from "./pixels.js";

const panel = (page: Page) => page.getByRole("region", { name: "Send" });
const notice = (page: Page) => page.getByRole("alert").filter({ visible: true });
/** Longer than the interface's half-second check. */
const A_CHECK_LATER = 900;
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

test.describe("when the page moves on without a reload during a send", () => {
	let release: () => void;

	test.beforeEach(async ({ extension, page }) => {
		release = extension.multica.hold(({ op }) => op === "createChat");
		await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
		await expect(panel(page)).toContainText("Sending 1 remark…");
		await expect.poll(() => extension.multica.requestsFor("createChat")).toHaveLength(1);
		await page.evaluate(() => history.pushState({}, "", "/other"));
		await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	});

	test("its end leaves the new page's comment and list alone", async ({ extension, page }) => {
		await commentOnText(page, "Sunday", "On the new page");
		await selectText(page, "#offer", "until");
		await page.keyboard.press("Alt+KeyC");
		await page.keyboard.type("Half a comm");
		release();
		await expect.poll(() => extension.multica.held.size).toBe(1);
		await page.waitForTimeout(300);
		await expect(page.getByRole("textbox")).toHaveValue("Half a comm");
		await expect(page.getByRole("alert").filter({ visible: true })).toHaveCount(0);
		await page.getByRole("button", { name: "Remarks 1" }).click();
		await expect(page.locator(".comment")).toHaveText(["On the new page"]);

		await page.keyboard.press("Escape");
		await page.evaluate(() => history.back());
		await page.getByRole("button", { name: "Send", exact: true }).click();
		await expect(link(page)).toBeVisible();
	});

	test("a refusal is told on the new page, and explained on its own", async ({
		extension,
		page,
	}) => {
		await commentOnText(page, "Sunday", "On the new page");
		extension.multica.failures.set("createChat", UNREACHABLE);
		release();
		await expect(page.getByRole("alert").filter({ visible: true })).toHaveText(
			`The review of ${LOCAL} wasn't sent. Go back to that page to see why.`,
		);
		await expect(page.getByRole("button", { name: "Remarks 1" })).toBeVisible();
		await expect(panel(page)).not.toContainText(UNREACHABLE.message);
		await page.evaluate(() => history.back());
		await expect(panel(page)).toContainText(UNREACHABLE.message);
	});

	test("a refusal stays told while the new page's review is sent, and until its own page is back", async ({
		extension,
		page,
	}) => {
		await commentOnText(page, "Sunday", "On the new page");
		const releaseSecond = extension.multica.hold(({ op }) => op === "sendMessage");
		await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
		await expect.poll(() => extension.multica.requestsFor("createChat")).toHaveLength(2);
		extension.multica.failures.set("createChat", UNREACHABLE);
		release();
		await expect(notice(page)).toContainText(`The review of ${LOCAL} wasn't sent.`);
		await page.waitForTimeout(A_CHECK_LATER);
		await expect(notice(page)).toBeVisible();
		releaseSecond();
		await expect(panel(page)).not.toContainText("Sending");
		await expect(notice(page)).toBeVisible();
		await page.evaluate(() => history.back());
		await expect(panel(page)).toContainText(UNREACHABLE.message);
		await expect(notice(page)).toHaveCount(0);
	});

	test("a refusal and a lost comment are both told", async ({ extension, page }) => {
		await selectText(page, "#offer", "until");
		await page.keyboard.press("Alt+KeyC");
		await page.keyboard.type("Half a comm");
		extension.multica.failures.set("createChat", UNREACHABLE);
		release();
		await expect(notice(page)).toContainText("wasn't sent");
		await page.evaluate(() => history.pushState({}, "", "/third"));
		await expect(notice(page)).toContainText("the comment you were writing was closed");
		await expect(notice(page)).toContainText("wasn't sent");
	});

	test("an unconfirmed review is told as one that may have arrived", async ({
		extension,
		page,
	}) => {
		extension.multica.losesAnswer = true;
		release();
		await expect(notice(page)).toHaveText(
			`Multica hasn't confirmed the review of ${LOCAL}, so it may have arrived. Go back to that page to retry it.`,
		);
		await page.evaluate(() => history.back());
		await expect(panel(page).getByRole("button", { name: "Retry" })).toBeVisible();
	});

	test("the new page's review can be sent at once", async ({ extension, page }) => {
		await commentOnText(page, "Sunday", "On the new page");
		await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
		await expect.poll(() => extension.multica.requestsFor("createChat")).toHaveLength(2);
		release();
		await expect(link(page)).toBeVisible();
		expect(extension.multica.held.size).toBe(2);
	});

	test("coming back before it ends shows the end", async ({ page }) => {
		await page.evaluate(() => history.back());
		await expect(panel(page)).toContainText("Sending 1 remark…");
		release();
		await expect(link(page)).toBeVisible();
	});
});

test("a send whose answer is lost isn't called unsent on another page", async ({ page }) => {
	await page.evaluate(() => {
		const send = toBackground;
		Object.assign(globalThis, {
			toBackground: async (request: Parameters<typeof send>[0]) => {
				if (request.type !== "send") {
					return send(request);
				}
				await new Promise((resolve) => {
					setTimeout(resolve, 1000);
				});
				return undefined;
			},
		});
	});
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await page.evaluate(() => history.pushState({}, "", "/other"));
	await expect(notice(page)).toHaveText(
		`It isn't clear how the review of ${LOCAL} ended. Go back to that page to see.`,
	);
});

test("a long address stays inside its notice", async ({ extension, page }) => {
	await page.evaluate(() => history.pushState({}, "", `/${"long".repeat(400)}`));
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	await commentOnText(page, "Sunday", "On a long address");
	const release = extension.multica.hold(({ op }) => op === "createChat");
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await page.evaluate(() => history.pushState({}, "", "/other"));
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	extension.multica.failures.set("createChat", UNREACHABLE);
	release();
	await expect(notice(page)).toBeInViewport({ ratio: 1 });
	expect(await notice(page).evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
});

test("a failed capture stays told during a send, until the next action", async ({
	extension,
	page,
}) => {
	const release = extension.multica.hold(({ op }) => op === "createChat");
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	extension.tabIsActive = false;
	await drawArea(page, { height: 80, width: 100, x: 100, y: 300 });
	await expect(notice(page)).toContainText("Another tab came to the front.");
	await page.waitForTimeout(A_CHECK_LATER);
	await expect(notice(page)).toBeVisible();
	release();
	await expect(link(page)).toBeVisible();
	await expect(notice(page)).toBeVisible();
	await commentOnText(page, "Sunday", "Which one?");
	await expect(notice(page)).toHaveCount(0);
});

test("a failed capture's notice goes when the next drawing starts", async ({ extension, page }) => {
	extension.tabIsActive = false;
	await drawArea(page, { height: 80, width: 100, x: 100, y: 300 });
	await expect(notice(page)).toBeVisible();
	await page.getByRole("button", { name: "Comment on an area" }).click();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("button", { name: "Comment on an area" })).toBeFocused();
	await expect(notice(page)).toHaveCount(0);
});

test("a failed capture's notice doesn't follow to the app's next page", async ({
	extension,
	page,
}) => {
	extension.tabIsActive = false;
	await drawArea(page, { height: 80, width: 100, x: 100, y: 300 });
	await expect(notice(page)).toBeVisible();
	await page.evaluate(() => history.pushState({}, "", "/other"));
	await expect(notice(page)).toHaveCount(0);
});

test("its own send doesn't ask for the page meanwhile", async ({ extension, page }) => {
	const release = extension.multica.hold(({ op }) => op === "createChat");
	await interceptAnswers(page, "page", { failure: "Asked for the page." });
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await page.waitForTimeout(A_CHECK_LATER);
	await expect(notice(page)).toHaveCount(0);
	release();
	await expect(link(page)).toBeVisible();
});

test("a page that can't be read is told until it can", async ({ page }) => {
	await page.evaluate(() => {
		Object.assign(globalThis, { working: toBackground });
	});
	await interceptAnswers(page, "page", { failure: "The page can't be read." });
	await page.evaluate(() => history.pushState({}, "", "#one"));
	await expect(notice(page)).toHaveText("The page can't be read.");
	const told = await notice(page).locator("p").elementHandle();
	await page.evaluate(() => history.pushState({}, "", "#again"));
	await page.waitForTimeout(A_CHECK_LATER);
	// The same notice put up anew would be read out again.
	expect(await told?.evaluate((text) => text.isConnected)).toBe(true);
	await page.evaluate("globalThis.toBackground = globalThis.working");
	await page.evaluate(() => {
		history.pushState({}, "", "#two");
	});
	await expect(notice(page)).toHaveCount(0);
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

test("says so when an edit that isn't saved would be left out", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await page.getByRole("button", { name: "Edit remark 1" }).click();
	await page.keyboard.type(" or not");
	await page.getByRole("button", { name: "Send", exact: true }).click();
	await expect(panel(page)).toContainText("You have a comment open.");
});

test("says why a send can't start, and shows the page as it is", async ({ page }) => {
	await page.evaluate(async () => {
		const reply = await toBackground<PageView>({ type: "page" });
		const id = reply.ok ? reply.value.remarks[0]?.id : undefined;
		await toBackground({ id, type: "deleteRemark" });
	});
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(panel(page)).toContainText("There are no remarks to send on this page.");
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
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
