import type { Page } from "@playwright/test";

import { busyRemarks, openBusyPage } from "./busy-page.js";
import {
	boxOf,
	commentOnText,
	expect,
	LOCAL,
	markedText,
	startCommentMode,
	test,
} from "./extension.js";

/** Counts each walk through the whole page, and each element whose visible text is read. */
const COUNTER = `{
	globalThis.counted = { reads: 0, walks: 0 };
	const { createTreeWalker, querySelectorAll } = Document.prototype;
	const { querySelectorAll: selectInside } = Element.prototype;
	const { get } = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "innerText");
	Document.prototype.createTreeWalker = function (...given) {
		counted.walks += 1;
		return createTreeWalker.apply(this, given);
	};
	Document.prototype.querySelectorAll = function (selector) {
		counted.walks += selector === "*" ? 1 : 0;
		return querySelectorAll.call(this, selector);
	};
	Element.prototype.querySelectorAll = function (selector) {
		counted.walks += selector === "*" ? 1 : 0;
		return selectInside.call(this, selector);
	};
	Object.defineProperty(HTMLElement.prototype, "innerText", {
		get() {
			counted.reads += 1;
			return get.call(this);
		},
	});
}`;

// The timer checks twice a second, so 10 seconds have 20 checks at most, however busy the Mac is.
for (const [presence, limit] of [
	["found", { reads: 0, walks: 0 }],
	["gone", { reads: 0, walks: 12 }],
	["alike", { reads: 15_000, walks: 12 }],
] as const) {
	test.describe(`with the remarks ${presence}`, () => {
		test.use({ stored: busyRemarks(presence) });

		test("looks through a busy page no more than it has to", async ({ extension, page }) => {
			await page.addInitScript({ content: COUNTER });
			await openBusyPage(page);
			await extension.clickButton();
			await expect(page.getByRole("region", { name: "Remarks" })).toBeVisible();
			await page.waitForTimeout(1000);
			await page.evaluate("Object.assign(counted, { reads: 0, walks: 0 })");
			await page.waitForTimeout(10_000);
			const counted = await page.evaluate<{ reads: number; walks: number }>("counted");
			expect.soft(counted.walks).toBeLessThanOrEqual(limit.walks);
			expect.soft(counted.reads).toBeLessThanOrEqual(limit.reads);
		});
	});
}

test.describe("when another page opened a remark of this one", () => {
	test.use({ stored: busyRemarks("gone") });

	test("looks for it at every check", async ({ extension, page }) => {
		await page.addInitScript({ content: COUNTER });
		await openBusyPage(page);
		await page.evaluate(() => toBackground({ id: "r0", type: "keepSelection" }));
		await extension.clickButton();
		await page.waitForTimeout(4500);
		// A search has 2 walks, one for texts and one for elements. With waits in between, there'd be 3 searches.
		const counted = await page.evaluate<{ walks: number }>("counted");
		expect(counted.walks).toBeGreaterThan(8);
	});
});

test("looks less often for what an open comment was about", async ({ extension, page }) => {
	await page.addInitScript({ content: COUNTER });
	await openBusyPage(page);
	await extension.clickButton();
	await startCommentMode(page);
	await page.locator("#p0").scrollIntoViewIfNeeded();
	const { x, y } = await boxOf(page, "#p0");
	await page.mouse.click(x + 5, y + 5);
	await expect(page.getByRole("textbox", { name: "Comment on the element" })).toBeFocused();
	await page.evaluate(() => document.querySelector("#p0")?.remove());
	await page.waitForTimeout(1000);
	await page.evaluate("Object.assign(counted, { reads: 0, walks: 0 })");
	await page.waitForTimeout(4000);
	// 8 checks at most, and a search on every fourth.
	const counted = await page.evaluate<{ walks: number }>("counted");
	expect(counted.walks).toBeGreaterThan(0);
	expect(counted.walks).toBeLessThanOrEqual(3);
});

const ORIGIN = "http://localhost:4319";
const STOCK = `${ORIGIN}/stock.html`;

/** A page of paragraphs, and a remark on the "In stock" that follows "Pears". */
async function openStock(page: Page, paragraphs: Array<string>) {
	const body = paragraphs.map((text) => `<p>${text}</p>`).join("");
	await page.route(STOCK, (route) => route.fulfill({ body, contentType: "text/html" }));
	await page.goto(STOCK);
}

/** The paragraph before each marked one. */
const markedAfter = (page: Page) =>
	page.evaluate(() =>
		[...(CSS.highlights.get("multica-review") ?? [])].map(
			(range) => range.startContainer.parentElement?.previousElementSibling?.textContent,
		),
	);

test.describe("with a quote whose words are there more than once", () => {
	test.use({
		stored: {
			[`site:${ORIGIN}`]: {
				remarks: [
					{
						address: STOCK,
						after: "Plums",
						before: "ApplesInstockPears",
						comment: "Look",
						id: "r1",
						kind: "text",
						picture: "none",
						quote: "In stock",
					},
				],
				send: { phase: "idle" },
				titles: {},
			},
		},
	});

	test("moves the mark once the right copy loads", async ({ extension, page }) => {
		await openStock(page, ["Apples", "In stock"]);
		await extension.clickButton();
		await expect.poll(() => markedAfter(page)).toEqual(["Apples"]);
		await page.evaluate(() => {
			document.body.insertAdjacentHTML("beforeend", "<p>Pears</p><p>In stock</p><p>Plums</p>");
		});
		await expect.poll(() => markedAfter(page)).toEqual(["Pears"]);
	});

	test("the panel says so when the words come back during a wait", async ({ extension, page }) => {
		await openStock(page, ["Apples"]);
		await extension.clickButton();
		await page.getByRole("button", { name: "Remarks 1" }).click();
		const gone = page.getByText("This text is no longer on the page.");
		await expect(gone).toBeVisible();
		// The first change is searched at once or after a wait, so the second one falls in a wait.
		await page.evaluate(async () => {
			document.body.append("Kiwis");
			await new Promise((resolve) => {
				setTimeout(resolve, 2200);
			});
			document.body.insertAdjacentHTML("beforeend", "<p>In stock</p>");
		});
		await expect(gone).toBeHidden();
	});

	const FIRST = ["Apples", "In stock", "Pears", "In stock", "Plums", "Figs", "In stock", "Figs"];
	for (const [side, before, after] of [
		["before", "Kiwis", "Plums"],
		["after", "Pears", "Kiwis"],
	] as const) {
		test(`moves the mark when the app writes other words ${side} it`, async ({
			extension,
			page,
		}) => {
			await openStock(page, FIRST);
			await extension.clickButton();
			await expect.poll(() => markedAfter(page)).toEqual(["Pears"]);
			// As an app does that keeps its elements and changes what they say.
			await page.evaluate(
				(rows) => {
					for (const [index, paragraph] of [...document.querySelectorAll("p")].entries()) {
						const text = paragraph.firstChild;
						if (text && text.nodeValue !== rows[index]) {
							text.nodeValue = rows[index] ?? "";
						}
					}
				},
				["Apples", "In stock", before, "In stock", after].concat([
					"Apples In stock Pears",
					"In stock",
					"Plums",
				]),
			);
			await expect.poll(() => markedAfter(page)).toEqual(["Apples In stock Pears"]);
		});
	}

	test("looks less often while only another copy is there, and leaves its mark alone", async ({
		extension,
		page,
	}) => {
		await page.addInitScript({ content: COUNTER });
		await openStock(page, ["Apples", "In stock"]);
		await extension.clickButton();
		await expect.poll(() => markedAfter(page)).toEqual(["Apples"]);
		await page.evaluate(() => {
			const [mark] = CSS.highlights.get("multica-review") ?? [];
			Object.assign(globalThis, { counted: { reads: 0, walks: 0 }, mark });
			const last = document.createElement("p");
			document.body.append(last);
			setInterval(() => {
				last.textContent = String(Math.random());
			}, 100);
		});
		await page.waitForTimeout(4000);
		// 8 checks at most, and a search on every fourth.
		const walks = await page.evaluate<number>("counted.walks");
		expect(walks).toBeGreaterThan(0);
		expect(walks).toBeLessThanOrEqual(3);
		expect(await page.evaluate("CSS.highlights.get('multica-review').has(mark)")).toBe(true);
	});

	test("reads the page no more once the mark is on the right copy", async ({ extension, page }) => {
		await page.addInitScript({ content: COUNTER });
		await openStock(page, [
			"Apples",
			"In stock",
			"<i>Pe</i>ars<b hidden>!</b>",
			"In stock",
			"Plums",
		]);
		await extension.clickButton();
		await expect.poll(() => markedAfter(page)).toEqual(["Pears!"]);
		await page.evaluate(() => {
			Object.assign(globalThis, { counted: { reads: 0, walks: 0 } });
			const last = document.createElement("p");
			document.body.append(last);
			setInterval(() => {
				last.textContent = String(Math.random());
			}, 100);
		});
		await page.waitForTimeout(3000);
		expect(await page.evaluate("counted.walks")).toBe(0);
	});
});

test("drops a mark whose words the page changes inside", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	const pin = page.getByRole("button", { name: "Remark 1: Wrong price" });
	await expect(pin).toBeVisible();
	await page.evaluate(() => {
		const [range] = CSS.highlights.get("multica-review") ?? [];
		const text = document.querySelector("#offer")?.firstChild;
		if (range && text && text === range.startContainer) {
			const at = range.startOffset + 3;
			const inserted = document.createRange();
			inserted.setStart(text, at);
			inserted.insertNode(document.createTextNode("NEW"));
		}
	});
	await expect(page.locator("#offer")).toContainText("2 fNEWor 1");
	await expect(pin).toBeHidden();
	expect((await markedText(page)).marks).toEqual([]);
});

test("moves a mark to the copy of its words that shows", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	const pin = page.getByRole("button", { name: "Remark 1: Wrong price" });
	await expect(pin).toBeVisible();
	await page.evaluate(() => {
		const offer = document.querySelector<HTMLElement>("#offer");
		const copy = offer?.cloneNode(true);
		if (offer && copy) {
			offer.after(copy);
			offer.hidden = true;
		}
	});
	await page.waitForTimeout(3000);
	await expect(pin).toBeVisible();
	expect((await markedText(page)).marks).toEqual(["2 for 1"]);
});
