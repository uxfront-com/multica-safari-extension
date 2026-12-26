import type { Page } from "@playwright/test";

import type { Request } from "../../src/shared/messages.js";
import {
	LOCAL,
	boxOf,
	commentOnArea,
	commentOnElement,
	commentOnText,
	commentToggle,
	expect,
	interceptAnswers,
	reviewOf,
	test,
} from "./extension.js";

/** Longer than the interface's half-second check. */
const A_CHECK_LATER = 700;

const pin = (page: Page, number: number) =>
	page.getByRole("group", { name: "Remarks on this page" }).getByRole("button", {
		name: new RegExp(`^Remark ${number}: `),
	});
const editor = (page: Page) => page.getByRole("textbox", { name: "Edit your comment" });

/** How far a pin's pointed corner is from the top left of a place. */
async function distance(page: Page, number: number, to: { x: number; y: number }) {
	const { height, width, x, y } = (await pin(page, number).boundingBox()) ?? {
		height: 0,
		width: 0,
		x: 1e6,
		y: 1e6,
	};
	return Math.max(Math.abs(x + width - to.x), Math.abs(y + height - to.y));
}

test.beforeEach(async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await page.locator("main").evaluate((main) => {
		main.style.padding = "80px";
	});
	await commentOnElement(page, "#buy", "Too small");
	await commentToggle(page).click();
	await commentOnArea(page, { height: 60, width: 90, x: 400, y: 300 }, "Too empty");
	await commentOnText(page, "2 for 1", "Wrong price");
});

test("every kind of remark has its numbered pin, at its place", async ({ page }) => {
	await expect(page.locator("button.pin")).toHaveText(["1", "2", "3"]);
	expect(await distance(page, 1, await boxOf(page, "#buy"))).toBeLessThan(8);
	expect(await distance(page, 2, { x: 400, y: 300 })).toBeLessThan(8);
	const quote = await page.evaluate(() => {
		const [mark] = CSS.highlights.get("multica-review") ?? [];
		const words = document.createRange();
		if (mark) {
			words.setStart(mark.startContainer, mark.startOffset);
			words.setEnd(mark.endContainer, mark.endOffset);
		}
		const { x, y } = words.getBoundingClientRect();
		return { x, y };
	});
	expect(await distance(page, 3, quote)).toBeLessThan(8);
});

for (const [name, change] of [
	["a scroll", () => scrollTo(0, 60)],
	[
		"a change of the layout",
		() => {
			document.querySelector("h1")?.style.setProperty("margin-top", "160px");
		},
	],
	[
		"a page that draws the element again",
		() => {
			const buy = document.querySelector("#buy");
			buy?.replaceWith(buy.cloneNode(true));
		},
	],
	[
		"new names in the page's code",
		() => {
			const buy = document.querySelector("#buy");
			if (buy) {
				buy.id = "css-1x2y3z";
				buy.before(Object.assign(document.createElement("button"), { textContent: "Sell" }));
			}
		},
	],
] as const) {
	test(`the pins stay at their places after ${name}`, async ({ page }) => {
		await page.evaluate(change);
		const buy = page.getByText("Buy", { exact: true });
		await expect
			.poll(async () => distance(page, 1, (await buy.boundingBox()) ?? { x: -1e6, y: -1e6 }))
			.toBeLessThan(8);
		await expect(page.locator("button.pin").filter({ visible: true })).toHaveCount(3);
	});
}

test("the pins are back after a reload", async ({ page }) => {
	await page.reload();
	await expect(page.locator("button.pin").filter({ visible: true })).toHaveText(["1", "2", "3"]);
	await page.addStyleTag({ content: "main { padding: 80px }" });
	await expect.poll(async () => distance(page, 1, await boxOf(page, "#buy"))).toBeLessThan(8);
});

test("an element that's gone keeps its remark in the list, and its pin goes", async ({ page }) => {
	await page.locator("#buy").evaluate((buy) => {
		buy.toggleAttribute("hidden", true);
	});
	await expect(pin(page, 1)).toHaveCount(0);
	await page.getByRole("button", { name: "Remarks 3" }).click();
	await expect(page.getByText("This element is no longer on the page.")).toBeVisible();
	await page.locator("#buy").evaluate((buy) => {
		buy.toggleAttribute("hidden", false);
	});
	await expect(pin(page, 1)).toBeVisible();
	await expect(page.getByText("This element is no longer on the page.")).toBeHidden();
});

for (const number of [1, 2, 3]) {
	test(`a click on pin ${number} opens its comment, to edit or delete`, async ({ page }) => {
		const { comment } = (await reviewOf(page)).remarks[number - 1] ?? { comment: "" };
		await pin(page, number).click();
		await expect(editor(page)).toBeFocused();
		await expect(editor(page)).toHaveValue(comment);
		await editor(page).fill("Changed");
		await page.keyboard.press("Meta+Enter");
		await expect(editor(page)).toHaveCount(0);
		await expect(pin(page, number)).toBeFocused();
		await expect(pin(page, number)).toHaveAccessibleName(`Remark ${number}: Changed`);
		expect((await reviewOf(page)).remarks).toHaveLength(3);

		await page.keyboard.press("Enter");
		await page.getByRole("button", { exact: true, name: "Delete" }).click();
		await expect(page.locator("button.pin")).toHaveCount(2);
		expect((await reviewOf(page)).remarks.map((remark) => remark.comment)).not.toContain("Changed");
	});
}

test("the pins can be clicked in comment mode", async ({ page }) => {
	await commentToggle(page).click();
	await pin(page, 1).click();
	await expect(editor(page)).toHaveValue("Too small");
});

test("pins at one place stand beside each other", async ({ page }) => {
	await commentOnElement(page, "#buy", "Wrong color");
	const [first, second] = [await pin(page, 1).boundingBox(), await pin(page, 4).boundingBox()];
	expect((second?.x ?? 0) - (first?.x ?? 0)).toBeGreaterThanOrEqual(24);
});

for (const [name, change] of [
	[
		"another kind of element took its id",
		(buy: Element) => {
			buy.replaceWith(
				Object.assign(document.createElement("a"), { href: "#", id: "buy", textContent: "Buy" }),
			);
		},
	],
	[
		"several others look like it",
		(buy: Element) => {
			const other = Object.assign(document.createElement("button"), { textContent: "Buy" });
			buy.replaceWith(other, other.cloneNode(true));
		},
	],
] as const) {
	test(`a remark's element is gone when ${name}`, async ({ page }) => {
		await page.locator("#buy").evaluate(change);
		await page.waitForTimeout(A_CHECK_LATER);
		await expect(pin(page, 1)).toHaveCount(0);
		await page.getByRole("button", { name: "Remarks 3" }).click();
		await expect(page.getByText("This element is no longer on the page.")).toBeVisible();
	});
}

test("the box opens to the left of a pin that has no room on its right", async ({ page }) => {
	// Taller than what a box goes under.
	await commentOnArea(page, { height: 200, width: 100, x: 1100, y: 200 }, "Too far");
	await pin(page, 4).click();
	await expect(editor(page)).toBeFocused();
	const box = await boxOf(page, ".composer");
	expect(box.x + box.width).toBeLessThanOrEqual((await pin(page, 4).boundingBox())?.x ?? 0);
});

test("a remark that's being sent can only be read", async ({ page }) => {
	await interceptAnswers(page, "review", {});
	await page.evaluate(() => {
		const ask = toBackground;
		Object.assign(globalThis, {
			toBackground: async (request: Partial<Request>) => {
				const reply = await ask<{ remarks: Array<{ id: string }> }>(request);
				return reply.ok && "remarks" in reply.value
					? {
							...reply,
							value: {
								...reply.value,
								send: {
									lockedIds: reply.value.remarks.map(({ id }) => id),
									phase: "unconfirmed",
									reason: "",
								},
							},
						}
					: reply;
			},
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await page.waitForTimeout(300);
	await pin(page, 1).click();
	const box = page.getByRole("group", { name: "Your comment" });
	await expect(box).toContainText("In a review that's being sent, so it can't change.");
	await expect(box.getByRole("textbox")).not.toBeEditable();
	await expect(box.getByRole("button")).toHaveText(["Close"]);
});
