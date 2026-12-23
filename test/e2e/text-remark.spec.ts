import type { PageView } from "../../src/shared/messages.js";
import {
	commentOnText,
	expect,
	LOCAL,
	markedText,
	SECURE,
	selectText,
	serveSecurely,
	test,
} from "./extension.js";

const FIELD = { name: "Comment on the selected text" };

test.beforeEach(({ page }) => serveSecurely(page));

for (const address of [LOCAL, SECURE]) {
	test(`keeps and marks a comment on text at ${address}`, async ({ extension, page }) => {
		await page.goto(address);
		await extension.clickButton();
		await commentOnText(page, "2 for 1", "Wrong price");

		expect(await markedText(page)).toEqual({ current: [], marks: ["2 for 1"] });
		expect(await page.evaluate(() => toBackground<PageView>({ type: "page" }))).toMatchObject({
			value: {
				address,
				remarks: [
					{
						after: "untilSunday.Buy",
						before: "SpringofferBuy",
						comment: "Wrong price",
						kind: "text",
						quote: "2 for 1",
					},
				],
			},
		});
	});
}

test("the mark changes the text's colour on screen, under a strict policy", async ({
	extension,
	page,
}) => {
	await page.goto(SECURE);
	await extension.clickButton();
	const offer = page.locator("#offer");
	const before = await offer.screenshot();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.evaluate(() => getSelection()?.removeAllRanges());
	expect((await offer.screenshot()).equals(before)).toBe(false);
});

test("offers a comment on text selected with the mouse, once the button is up", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	const offered = page.getByRole("button", { name: /^Comment ⌥C/ });
	const box = await page.locator("#offer").boundingBox();
	const y = (box?.y ?? 0) + 8;
	await page.mouse.move((box?.x ?? 0) + 1, y);
	await page.mouse.down();
	await page.mouse.move((box?.x ?? 0) + 100, y, { steps: 4 });
	await expect(offered).toBeHidden();
	await page.mouse.up();
	await expect(offered).toBeVisible();
	await page.mouse.click(400, 400);
	await expect(offered).toBeHidden();
});

test("quotes several blocks on their own lines, without what's hidden", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await page.evaluate(() => {
		document.querySelector("main")?.insertAdjacentHTML(
			"afterbegin",
			`<div id="many"><p>One  <b>bold</b>
				line</p><p hidden>Hidden</p><script>var no</script><p>Two<br>Three</p></div>`,
		);
	});
	await extension.clickButton();
	await page.evaluate(() => {
		const many = document.querySelector("#many");
		if (many) {
			getSelection()?.selectAllChildren(many);
		}
	});
	await page.keyboard.press("Alt+KeyC");
	await page.getByRole("textbox", FIELD).fill("Reword");
	await page.keyboard.press("Meta+Enter");
	await expect(page.getByRole("button", { name: "Remarks 1" })).toBeFocused();
	expect(await page.evaluate(() => toBackground<PageView>({ type: "page" }))).toMatchObject({
		value: { remarks: [{ quote: "One bold line\nTwo\nThree" }] },
	});
	expect((await markedText(page)).marks).toHaveLength(1);
});

test("marks the same place again when its words repeat, and follows a page that redraws", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	const redraw = (html: string) =>
		page.evaluate((next) => {
			const offer = document.querySelector("#offer");
			if (offer) {
				offer.innerHTML = next;
			}
		}, html);
	await redraw("Sale now, big Sale later");
	await page.evaluate(() => {
		const text = document.querySelector("#offer")?.firstChild;
		if (text) {
			getSelection()?.setBaseAndExtent(text, 14, text, 18);
		}
	});
	await page.keyboard.press("Alt+KeyC");
	await page.getByRole("textbox", FIELD).fill("Second one");
	await page.keyboard.press("Meta+Enter");
	await page.getByRole("button", { name: "Remarks 1" }).click();

	const start = () =>
		page.evaluate(() => [...(CSS.highlights.get("multica-review") ?? [])][0]?.startOffset);
	expect(await start()).toBe(14);
	await redraw("New! Sale now, big Sale later");
	await expect.poll(start).toBe(19);

	const gone = page.getByText("This text is no longer on the page.");
	await expect(gone).toBeHidden();
	await redraw("Nothing left");
	await expect(gone).toBeVisible();
	expect((await markedText(page)).marks).toEqual([]);
});

test("Escape closes the comment and keeps nothing", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.getByRole("button", { name: /^Comment ⌥C/ }).click();
	await expect(page.getByRole("textbox", FIELD)).toBeFocused();
	expect((await markedText(page)).current).toEqual(["2 for 1"]);
	await page.keyboard.type("Never mind");
	await page.keyboard.press("Escape");
	await expect(page.getByRole("textbox", FIELD)).toHaveCount(0);
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	expect(await markedText(page)).toEqual({ current: [], marks: [] });
});

test("an empty comment can't be saved", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.keyboard.press("Alt+KeyC");
	await page.keyboard.type("  ");
	await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
	await page.keyboard.press("Meta+Enter");
	await expect(page.getByRole("textbox", FIELD)).toBeVisible();
});

test("keeps typed keys from the page's own shortcuts", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await page.evaluate(() => {
		const seen: Array<string> = [];
		Object.assign(globalThis, { seen });
		for (const type of ["keydown", "keypress", "keyup"]) {
			for (const target of [document, document.body, document.documentElement]) {
				for (const capture of [true, false]) {
					target.addEventListener(type, () => seen.push(type), { capture });
				}
			}
		}
	});
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.getByRole("button", { name: /^Comment ⌥C/ }).click();
	await page.keyboard.type("jk?");
	await expect(page.getByRole("textbox", FIELD)).toHaveValue("jk?");
	expect(await page.evaluate("seen")).toEqual([]);

	await page.keyboard.press("Escape");
	await page.locator("#buy").focus();
	await page.keyboard.press("j");
	expect(await page.evaluate("seen.length")).toBeGreaterThan(0);
});

test("follows an app that changes its address without a reload", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.evaluate(() => history.pushState({}, "", "/other.html"));
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
	await page.evaluate(() => history.back());
	await expect(page.getByRole("button", { name: "Remarks 1" })).toBeVisible();
});

test("says so when the page moves on under an open comment", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.keyboard.press("Alt+KeyC");
	await page.keyboard.type("Half wri");
	await page.evaluate(() => history.pushState({}, "", "/other.html"));
	await expect(page.getByText("The page changed, so the comment")).toBeVisible();
	await expect(page.getByRole("textbox", FIELD)).toHaveCount(0);
});

test("a new fragment on the page keeps the open comment", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.keyboard.press("Alt+KeyC");
	await page.keyboard.type("Half wri");
	await page.evaluate(() => {
		location.hash = "offer";
	});
	await page.waitForTimeout(1200);
	await expect(page.getByRole("textbox", FIELD)).toHaveValue("Half wri");
});
