import type { Page } from "@playwright/test";

import type { Draft, SiteView } from "../../src/shared/messages.js";
import { answered, UNREACHABLE } from "../support/fake-multica.js";
import {
	LOCAL,
	commentOnArea,
	commentOnText,
	commentToggle,
	cover,
	drawArea,
	expect,
	interceptAnswers,
	quoteWithKey,
	reviewOf,
	selectText,
	startCommentMode,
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
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	await page.getByRole("combobox", { name: "Workspace" }).selectOption("Studio");
	await expect(page.getByRole("combobox", { name: "Agent" })).toHaveValue("agent-1");
});

test("shows a link to the result, and empties the list", async ({ extension, page }) => {
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(link(page)).toHaveAttribute(
		"href",
		"https://app.example/studio/chat?session=chat-2",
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

	await page.getByRole("button", { exact: true, name: "Change" }).click();
	await panel(page).getByRole("button", { name: "Retry" }).click();
	await expect(link(page)).toBeVisible();
	await expect(panel(page).getByRole("button", { name: "Send 1 remark" })).toBeEnabled();
	expect(extension.multica.held.size).toBe(1);
	expect([...extension.multica.held.values()][0]?.content).not.toContain("Which one?");
});

test("an edit that isn't saved when its remark gets locked comes back as a new one", async ({
	extension,
	page,
}) => {
	extension.multica.losesAnswer = true;
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(panel(page)).toContainText("Multica didn't answer in time.");
	// What another tab holds when this one sends the review.
	const [remark] = (await reviewOf(page)).remarks;
	if (remark?.kind !== "text") {
		throw new Error("The review has no text remark");
	}
	const { after, before, id, kind, quote } = remark;
	const draft: Draft = {
		comment: "Wrong price, twice",
		remarkId: id,
		subject: { after, before, kind, quote },
	};
	await page.evaluate((kept) => toBackground({ draft: kept, type: "keepDraft" }), draft);
	await page.reload();
	const field = page.getByRole("textbox", { name: "Comment on the selected text" });
	await expect(field).toHaveValue("Wrong price, twice");
	await expect(page.locator(".composer")).toContainText("so this saves as a new one.");
	await field.press("Meta+Enter");
	await expect(field).toHaveCount(0);
	expect((await reviewOf(page)).remarks).toMatchObject([
		{ comment: "Wrong price" },
		{ comment: "Wrong price, twice" },
	]);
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
	await page.getByRole("button", { exact: true, name: "Change" }).click();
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
		await expect(page.locator("button.pin")).toHaveCount(0);
	});

	test("its end leaves the new page's comment and list alone", async ({ extension, page }) => {
		await commentOnText(page, "Sunday", "On the new page");
		await selectText(page, "#offer", "until");
		await quoteWithKey(page);
		await page.keyboard.type("Half a comm");
		release();
		await expect.poll(() => extension.multica.held.size).toBe(1);
		await expect(link(page)).toBeVisible();
		await expect(page.getByRole("textbox")).toHaveValue("Half a comm");
		await expect(notice(page)).toHaveCount(0);
		await page.getByRole("button", { name: "Remarks 1" }).click();
		await expect(page.locator(".comment")).toHaveText(["On the new page"]);
	});

	test("the site's next review waits for its end, then can be sent", async ({
		extension,
		page,
	}) => {
		await commentOnText(page, "Sunday", "On the new page");
		await expect(panel(page)).toContainText("Sending 1 remark…");
		await expect(panel(page).getByRole("button")).toHaveCount(0);
		release();
		await expect(link(page)).toBeVisible();
		await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
		await expect.poll(() => extension.multica.held.size).toBe(2);
	});

	test("a refusal is explained on the new page, with the remark it left", async ({
		extension,
		page,
	}) => {
		extension.multica.failures.set("createChat", UNREACHABLE);
		release();
		await expect(panel(page)).toContainText(UNREACHABLE.message);
		await expect(panel(page)).toContainText("1 of these remarks is on another page of this site.");
		await expect(panel(page).getByRole("button", { name: "Send 1 remark" })).toBeVisible();
	});

	test("an unconfirmed review can be retried from the new page", async ({ extension, page }) => {
		extension.multica.losesAnswer = true;
		release();
		await panel(page).getByRole("button", { name: "Retry" }).click();
		await expect(link(page)).toBeVisible();
		expect(extension.multica.held.size).toBe(1);
	});

	test("a refusal and a lost comment are both told", async ({ extension, page }) => {
		await panel(page).focus();
		await page.keyboard.press("Escape");
		await selectText(page, "#offer", "until");
		await quoteWithKey(page);
		await page.keyboard.type("Half a comm");
		extension.multica.failures.set("createChat", UNREACHABLE);
		release();
		await expect(notice(page)).toContainText("wasn't sent");
		await page.evaluate(() => history.pushState({}, "", "/third"));
		await expect(notice(page)).toContainText("The comment you were writing is kept");
		await expect(notice(page)).toContainText("wasn't sent");
	});

	test("coming back before it ends shows the end", async ({ page }) => {
		await page.evaluate(() => history.back());
		await expect(panel(page)).toContainText("Sending 1 remark…");
		release();
		await expect(link(page)).toBeVisible();
	});
});

test.describe("when the panel is closed during a send", () => {
	let release: () => void;

	test.beforeEach(async ({ extension, page }) => {
		release = extension.multica.hold(({ op }) => op === "createChat");
		await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
		await expect.poll(() => extension.multica.requestsFor("createChat")).toHaveLength(1);
		await panel(page).focus();
		await page.keyboard.press("Escape");
		await expect(panel(page)).toHaveCount(0);
	});

	test("a refusal is told until the panel is opened, which explains it", async ({
		extension,
		page,
	}) => {
		extension.multica.failures.set("createChat", UNREACHABLE);
		release();
		await expect(notice(page)).toHaveText("Your review wasn't sent. Open Change to see why.");
		await page.waitForTimeout(A_CHECK_LATER);
		await expect(notice(page)).toBeVisible();
		await page.getByRole("button", { exact: true, name: "Change" }).click();
		await expect(panel(page)).toContainText(UNREACHABLE.message);
		await expect(notice(page)).toHaveCount(0);
	});

	test("an unconfirmed review is told as one that may have arrived", async ({
		extension,
		page,
	}) => {
		extension.multica.losesAnswer = true;
		release();
		await expect(notice(page)).toHaveText(
			"Multica hasn't confirmed your review, so it may have arrived. Open Change to retry it.",
		);
	});

	test("a review that arrived needs no notice", async ({ page }) => {
		release();
		await expect(page.getByRole("status")).toHaveText("The review was sent");
		await expect(notice(page)).toHaveCount(0);
	});
});

test("a send whose answer is lost on its way to the page isn't called unsent", async ({ page }) => {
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
	await panel(page).focus();
	await page.keyboard.press("Escape");
	await expect(notice(page)).toHaveText("It isn't clear how the review ended. Open Change to see.");
});

test("a long word stays inside its notice", async ({ page }) => {
	await interceptAnswers(page, "capture", { failure: "long".repeat(400) });
	await drawArea(page, { height: 80, width: 100, x: 100, y: 300 });
	await expect(notice(page)).toBeInViewport({ ratio: 1 });
	expect(await notice(page).evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
});

test("sends the remarks of every page of the site, and says that some are elsewhere", async ({
	extension,
	page,
}) => {
	await page.goto(`${LOCAL}?page=2`);
	await expect(page.getByRole("button", { name: "Remarks 1" })).toBeVisible();
	await commentOnText(page, "Sunday", "On the second page");
	await page.getByRole("button", { name: "Remarks 2" }).click();
	// It has the number that the agent gets.
	await expect(page.getByRole("button", { name: "Edit remark 2" })).toBeVisible();
	const number = await page
		.getByRole("group", { name: "This page" })
		.locator(".remark")
		.evaluate((item) => getComputedStyle(item, "::before").content);
	expect(number).toBe('"2"');
	await page.getByRole("button", { exact: true, name: "Change" }).click();
	await page.getByRole("combobox", { name: "Workspace" }).selectOption("Studio");
	await expect(panel(page)).toContainText("1 of these remarks is on another page of this site.");
	await panel(page).getByRole("button", { name: "Send 2 remarks" }).click();
	await expect(link(page)).toBeVisible();
	expect(extension.multica.held.size).toBe(1);
	const [review] = extension.multica.held.values();
	expect(review?.content).toContain(`## Page: <${LOCAL}>`);
	expect(review?.content).toContain(`## Page: <${LOCAL}?page=2>`);
	const title = await page.title();
	expect(review?.content).toContain(`\n${title}\n`);
	expect(review?.content).toMatch(
		/Seen in: Safari [\d.]+, a viewport of 1280 by 720 pixels, a pixel ratio of 2 and the light color scheme\./,
	);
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
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await commentOnText(page, "Sunday", "Which one?");
	await expect(notice(page)).toHaveCount(0);
});

test("a failed capture's notice goes when comment mode starts again", async ({
	extension,
	page,
}) => {
	extension.tabIsActive = false;
	await drawArea(page, { height: 80, width: 100, x: 100, y: 300 });
	await expect(notice(page)).toBeVisible();
	await commentToggle(page).click();
	await expect(cover(page)).toHaveCount(0);
	await commentToggle(page).click();
	await expect(cover(page)).toBeVisible();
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
	await interceptAnswers(page, "review", { failure: "Asked for the page." });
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
	await interceptAnswers(page, "review", { failure: "The page can't be read." });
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
	await expect(panel(page)).toContainText("weren't sent");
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
	await expect(panel(page)).toContainText("Multica left 2 screenshots off the message");
});

test("says so when a comment that isn't saved would be left out", async ({ page }) => {
	await page.locator("#offer").dblclick({ position: { x: 5, y: 5 } });
	await quoteWithKey(page);
	await page.keyboard.type("Half");
	await expect(panel(page)).toContainText("You have a comment open.");
	await page.keyboard.press("Escape");
	await page.getByRole("button", { name: "Discard" }).click();
	await expect(panel(page)).not.toContainText("You have a comment open.");
});

test("says so when an edit that isn't saved would be left out", async ({ page }) => {
	await page.getByRole("button", { name: "Remarks 1" }).click();
	await page.getByRole("button", { name: "Edit remark 1" }).click();
	await page.keyboard.type(" or not");
	await expect(panel(page)).toContainText("You have a comment open.");
});

test("says why a send can't start, and shows the page as it is", async ({ page }) => {
	await page.evaluate(async () => {
		const reply = await toBackground<SiteView>({ type: "review" });
		const id = reply.ok ? reply.value.remarks[0]?.id : undefined;
		await toBackground({ id, type: "deleteRemark" });
	});
	await panel(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(panel(page)).toContainText("There are no remarks to send on this site.");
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

test("a page's script can't ask for a comment as the menu does", async ({ extension, page }) => {
	await selectText(page, "#offer", "2 for 1");
	await page.evaluate(() => {
		const message = { selectionText: "2 for 1", type: "commentOnThis" };
		postMessage(message, "*");
		for (const target of [document.body, document.querySelector("multica-review")]) {
			target?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, composed: true }));
			target?.dispatchEvent(new CustomEvent("commentOnThis", { bubbles: true, detail: message }));
			target?.dispatchEvent(new MessageEvent("message", { bubbles: true, data: message }));
		}
	});
	await page.waitForTimeout(200);
	await expect(page.getByRole("textbox")).toHaveCount(0);
	await extension.chooseMenuItem("2 for 1");
	await expect(page.getByRole("textbox", { name: "Comment on the selected text" })).toBeVisible();
});

test("a page's script can't work the pins, the cover, Undo, the panel, the labels or the menu's way in", async ({
	extension,
	page,
}) => {
	await commentOnText(page, "Sunday", "Which one?");
	await page.getByRole("button", { name: /^Remark 2: / }).click();
	await page.getByRole("button", { exact: true, name: "Delete" }).click();
	await expect(page.getByRole("button", { exact: true, name: "Undo" })).toBeVisible();
	await page.getByRole("button", { name: /^Remarks/ }).click();
	await startCommentMode(page);
	// The tests can look inside the interface. A page can't, so this gives it more than it has.
	await page.locator("multica-review").evaluate((host) => {
		const parts = host.shadowRoot?.querySelectorAll<HTMLElement>(
			".pin, .undo button, .cover, .toolbar button, .panel button, .panel h2, .panel li, .sheet button",
		);
		for (const target of [host, document, ...(parts ?? [])]) {
			for (const type of ["pointerdown", "pointerup", "click"]) {
				target.dispatchEvent(
					new PointerEvent(type, { bubbles: true, clientX: 90, clientY: 90, composed: true }),
				);
			}
			target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
			target.dispatchEvent(
				new KeyboardEvent("keydown", { bubbles: true, key: "z", metaKey: true }),
			);
			target.dispatchEvent(new CustomEvent("commentOnThis", { bubbles: true }));
		}
		window.postMessage({ type: "commentOnThis" }, "*");
	});
	await page.waitForTimeout(500);
	await expect(page.getByRole("textbox")).toHaveCount(0);
	await expect(page.locator("button.pin")).toHaveCount(1);
	expect((await reviewOf(page)).remarks).toHaveLength(1);
	await expect(cover(page)).toBeVisible();
	await expect(page.getByRole("region", { name: "Remarks" })).toBeVisible();
	expect(extension.multica.requestsFor("createChat")).toHaveLength(0);
});
