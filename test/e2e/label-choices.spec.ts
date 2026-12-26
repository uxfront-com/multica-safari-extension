import type { Page } from "@playwright/test";

import type { Request } from "../../src/shared/messages.js";
import {
	ANSWER_LOST,
	AUTOMERGE,
	BUG,
	IDEA,
	LAB,
	STUDIO,
	UNREACHABLE,
} from "../support/fake-multica.js";
import {
	LOCAL,
	PHONE,
	SECURE,
	changeButton,
	chooseWorkspace,
	commentOnText,
	expect,
	interceptAnswers,
	reviewOf,
	sendSheet,
	serveSecurely,
	resize,
	test,
} from "./extension.js";
import type { Extension } from "./extension.js";

const label = (page: Page, name: string) => page.getByRole("checkbox", { name });
const options = (page: Page) =>
	page.getByRole("group", { exact: true, name: "Labels" }).getByRole("checkbox");
/** The names beside the send button. */
const chips = (page: Page) => page.locator(".toolbar .chip");
const workspace = (page: Page) => page.getByRole("combobox", { name: "Workspace" });
const link = (page: Page) => page.getByRole("link", { name: "Open the chat in Multica" });
const sendTo = (page: Page, name: string) => page.getByRole("button", { exact: true, name });

const savedLabels = async (page: Page) =>
	((await reviewOf(page)).labels ?? []).map(({ name }) => name);
const messageOf = ({ multica }: Extension) => [...multica.held.values()].at(-1)?.content ?? "";

test.beforeEach(async ({ extension, page }) => {
	await serveSecurely(page);
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await chooseWorkspace(page, "Studio");
	await expect(options(page)).toHaveCount(2);
});

test("shows each label's color and name, with none chosen", async ({ page }) => {
	for (const { color, name } of [BUG, AUTOMERGE]) {
		await expect(label(page, name)).not.toBeChecked();
		const row = page.locator(".label-option").filter({ hasText: name });
		const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
		await expect(row.locator(".swatch")).toHaveCSS(
			"background-color",
			`rgb(${red}, ${green}, ${blue})`,
		);
	}
	await expect(chips(page)).toHaveCount(0);
	await expect(page.getByRole("button", { name: /^Labels:/ })).toHaveCount(0);
});

for (const names of [[], ["bug"], ["bug", "automerge"]]) {
	test(`${names.length} chosen labels are beside Send, and reach Multica with the review`, async ({
		extension,
		page,
	}) => {
		for (const name of names) {
			await label(page, name).check();
		}
		await expect(chips(page)).toHaveText(names);
		const button = [
			"Send 1 to Triager",
			...(names.length > 0 ? [`labels: ${names.join(", ")}`] : []),
		];
		await page.keyboard.press("Escape");
		await sendTo(page, button.join(", ")).click();
		await expect(link(page)).toBeVisible();
		const message = messageOf(extension);
		for (const { id, name } of [BUG, AUTOMERGE]) {
			expect(message.includes(id), name).toBe(names.includes(name));
		}
		// They were for that review only.
		await expect(chips(page)).toHaveCount(0);
		await commentOnText(page, "Sunday", "Which one?");
		await expect(chips(page)).toHaveCount(0);
		await sendTo(page, "Send 1 to Triager").click();
		await expect.poll(() => extension.multica.held.size).toBe(2);
		expect(messageOf(extension)).not.toContain("label-");
	});
}

test("a label can be taken off again", async ({ page }) => {
	await label(page, "bug").check();
	await expect(chips(page)).toHaveText(["bug"]);
	await label(page, "bug").uncheck();
	await expect(chips(page)).toHaveCount(0);
	await expect.poll(() => savedLabels(page)).toEqual([]);
});

test("a send waits for the label that was chosen just before it", async ({ extension, page }) => {
	await page.evaluate(() => {
		const send = toBackground;
		Object.assign(globalThis, {
			toBackground: async (request: Partial<Request>) => {
				if (request.type === "choose") {
					await new Promise((resolve) => {
						setTimeout(resolve, 800);
					});
				}
				return send(request);
			},
		});
	});
	await label(page, "automerge").check();
	await sendTo(page, "Send 1 to Triager, labels: automerge").click();
	await expect(link(page)).toBeVisible();
	expect(messageOf(extension)).toContain(AUTOMERGE.id);
	expect(await savedLabels(page)).toEqual([]);
});

test("a label stays when the choices open again while it's still being saved", async ({ page }) => {
	await interceptAnswers(page, "choose", { delay: 800 });
	await label(page, "bug").check();
	await changeButton(page).click();
	await changeButton(page).click();
	await page.waitForTimeout(1200);
	await expect(label(page, "bug")).toBeChecked();
	await expect(chips(page)).toHaveText(["bug"]);
	expect(await savedLabels(page)).toEqual(["bug"]);
});

test("a label that can't be saved goes back, and says why", async ({ extension, page }) => {
	await interceptAnswers(page, "choose", { failure: "It can't be saved now." });
	await label(page, "bug").click();
	await expect(sendSheet(page)).toContainText("It can't be saved now.");
	await expect(label(page, "bug")).not.toBeChecked();
	await expect(chips(page)).toHaveCount(0);
	expect(extension.multica.requestsFor("createChat")).toHaveLength(0);
});

test("a label added in Multica shows when the choices open again", async ({ extension, page }) => {
	extension.multica.labels.set(STUDIO.id, [BUG, AUTOMERGE, IDEA]);
	await changeButton(page).click();
	await changeButton(page).click();
	await expect(options(page)).toHaveCount(3);
	await expect(label(page, "idea")).toBeVisible();
});

test("a reload in the middle of a change to another workspace keeps the first agent and its labels", async ({
	extension,
	page,
}) => {
	await label(page, "bug").check();
	const release = extension.multica.hold(
		(request) => request.op === "targets" && request.workspaceId === LAB.id,
	);
	await workspace(page).selectOption("Lab");
	await expect(sendSheet(page)).toContainText("Loading its projects and agents…");
	await page.reload();
	await expect(sendTo(page, "Send 1 to Triager, labels: bug")).toBeVisible();
	await expect(chips(page)).toHaveText(["bug"]);
	release();
});

test("a reload after the change shows the new agent and its label, and the review goes there", async ({
	extension,
	page,
}) => {
	await label(page, "bug").check();
	await workspace(page).selectOption("Lab");
	await expect(sendTo(page, "Send 1 to Tester")).toBeVisible();
	await label(page, "idea").check();
	await expect.poll(() => savedLabels(page)).toEqual(["idea"]);
	await page.reload();
	await sendTo(page, "Send 1 to Tester, labels: idea").click();
	await expect(link(page)).toBeVisible();
	expect(extension.multica.requestsFor("createChat")).toMatchObject([
		{ agentId: "agent-2", projectId: "project-2", workspaceId: LAB.id },
	]);
	expect(messageOf(extension)).toContain(IDEA.id);
	expect(messageOf(extension)).not.toContain(BUG.id);
});

test("on a new site, a reload in the middle of the choices leaves no label", async ({
	extension,
	page,
}) => {
	await label(page, "bug").check();
	await page.goto(SECURE);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	const release = extension.multica.hold(({ op }) => op === "targets");
	await changeButton(page).click();
	await workspace(page).selectOption("Studio");
	await page.reload();
	await expect(sendTo(page, "Send 1")).toBeVisible();
	await expect(chips(page)).toHaveCount(0);
	release();
	expect(await savedLabels(page)).toEqual([]);
});

const SIX = [
	"bug",
	"needs a design review",
	"accessibility",
	"storefront",
	"customer-reported",
	"automerge",
];

for (const [size, viewport] of [
	["a desktop", { height: 720, width: 1280 }],
	["a phone", PHONE],
] as const) {
	test(`6 chosen names all show in full on ${size}, after a reload and on another page`, async ({
		extension,
		page,
	}) => {
		extension.multica.labels.set(
			STUDIO.id,
			SIX.map((name, index) => ({ color: "#0b6e8f", id: `label-${index}`, name })),
		);
		await resize(page, viewport);
		await changeButton(page).click();
		await changeButton(page).click();
		for (const name of SIX) {
			await label(page, name).check();
		}
		await expect.poll(() => savedLabels(page)).toEqual(SIX);
		await page.keyboard.press("Escape");
		const allShow = async () => {
			await expect(chips(page)).toHaveText(SIX);
			const toolbar = page.getByRole("toolbar");
			const box = await toolbar.boundingBox();
			for (const chip of await chips(page).all()) {
				await expect(chip).toBeInViewport({ ratio: 1 });
				expect(await chip.evaluate((it) => it.scrollWidth - it.clientWidth)).toBeLessThanOrEqual(0);
				const { width = 0, x = 0 } = (await chip.boundingBox()) ?? {};
				expect(x + width).toBeLessThanOrEqual((box?.x ?? 0) + (box?.width ?? 0));
			}
			await expect(sendTo(page, `Send 1 to Triager, labels: ${SIX.join(", ")}`)).toBeVisible();
		};
		await allShow();
		await page.reload();
		await allShow();
		await page.goto(`${LOCAL}?page=2`);
		await allShow();
		await page.getByRole("button", { name: /^Remarks/ }).click();
		await allShow();
		// A press on the names opens the choices.
		await page.getByRole("button", { name: /^Labels:/ }).click();
		await expect(label(page, "storefront")).toBeChecked();
	});
}

test("labels that can't be read say why, and a send without them still works", async ({
	extension,
	page,
}) => {
	extension.multica.failures.set("labels", UNREACHABLE);
	await changeButton(page).click();
	await changeButton(page).click();
	const group = page.getByRole("group", { exact: true, name: "Labels" });
	await expect(group).toContainText("The labels can't be read. Multica can't be reached.");
	await sendSheet(page).getByRole("button", { name: "Send 1 remark" }).click();
	await expect(link(page)).toBeVisible();
	expect(extension.multica.held.size).toBe(1);
});

test("Try again reads the labels that couldn't be read", async ({ extension, page }) => {
	extension.multica.failures.set("labels", UNREACHABLE);
	await changeButton(page).click();
	await changeButton(page).click();
	await expect(sendSheet(page)).toContainText("The labels can't be read.");
	await expect(options(page)).toHaveCount(0);
	extension.multica.failures.clear();
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(options(page)).toHaveCount(2);
});

test("a workspace without labels says so", async ({ extension, page }) => {
	extension.multica.labels.set(LAB.id, []);
	await workspace(page).selectOption("Lab");
	await expect(sendSheet(page)).toContainText("This workspace has no labels.");
});

test("a refused send keeps the labels, on screen and after a reload", async ({
	extension,
	page,
}) => {
	await label(page, "bug").check();
	extension.multica.failures.set("createChat", UNREACHABLE);
	const send = sendTo(page, "Send 1 to Triager, labels: bug");
	await send.click();
	await expect(sendSheet(page)).toContainText("Multica can't be reached.");
	await expect(label(page, "bug")).toBeChecked();
	await expect(chips(page)).toHaveText(["bug"]);
	await page.reload();
	extension.multica.failures.clear();
	await send.click();
	await expect(link(page)).toBeVisible();
	expect(messageOf(extension)).toContain(BUG.id);
});

test("a retry of a lost answer carries the same labels, and leaves none for the next review", async ({
	extension,
	page,
}) => {
	await label(page, "automerge").check();
	extension.multica.failures.set("sendMessage", ANSWER_LOST);
	await sendTo(page, "Send 1 to Triager, labels: automerge").click();
	const retry = page.getByRole("button", { name: "Retry" });
	await expect(retry).toBeVisible();
	extension.multica.failures.clear();
	await retry.click();
	await expect(link(page)).toBeVisible();
	expect(messageOf(extension)).toContain(AUTOMERGE.id);
	await expect(chips(page)).toHaveCount(0);
});

test("another workspace clears the labels, and the first one doesn't bring them back", async ({
	page,
}) => {
	await label(page, "bug").check();
	await workspace(page).selectOption("Lab");
	await expect(label(page, "idea")).not.toBeChecked();
	await expect(chips(page)).toHaveCount(0);
	await workspace(page).selectOption("Studio");
	await expect(label(page, "bug")).not.toBeChecked();
	await expect.poll(() => savedLabels(page)).toEqual([]);
});

test("a label that's gone stays marked until it's taken off, and stops the send", async ({
	extension,
	page,
}) => {
	await label(page, "automerge").check();
	await expect.poll(() => savedLabels(page)).toEqual(["automerge"]);
	extension.multica.labels.set(STUDIO.id, [BUG]);
	await page.keyboard.press("Escape");
	await sendTo(page, "Send 1 to Triager, labels: automerge").click();
	await expect(sendSheet(page)).toContainText(
		"The label “automerge” is no longer in Multica. Take it off, then send again.",
	);
	const gone = page.locator(".label-option").filter({ hasText: "automerge" });
	await expect(gone.getByText("no longer in Multica")).toBeVisible();
	expect(extension.multica.held.size).toBe(0);
	await label(page, "automerge").click();
	await expect(gone).toHaveCount(0);
	await sendTo(page, "Send 1 to Triager").click();
	await expect(link(page)).toBeVisible();
	expect(messageOf(extension)).not.toContain(AUTOMERGE.id);
});

test("a color that isn't one leaves the swatch empty", async ({ extension, page }) => {
	const color = "red; background-image: url(https://shop.example/a.png)";
	extension.multica.labels.set(STUDIO.id, [{ ...BUG, color }]);
	await changeButton(page).click();
	await changeButton(page).click();
	await expect(options(page)).toHaveCount(1);
	await expect(page.locator(".label-option .swatch")).toHaveAttribute("style", "");
});
