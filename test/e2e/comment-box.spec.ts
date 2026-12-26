import { LOCAL, drawArea, expect, reviewOf, test } from "./extension.js";

test("a press on Save counts when it starts right after an area's comment opens", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await drawArea(page, { height: 60, width: 90, x: 400, y: 300 });
	await page.getByRole("textbox", { name: "Comment on the area" }).fill("Too empty");
	await page.getByRole("button", { name: "Save" }).hover();
	const box = page.locator(".composer");
	const before = await box.boundingBox();
	await page.mouse.down();
	await page.waitForTimeout(700);
	expect((await box.boundingBox())?.y).toBe(before?.y);
	await page.mouse.up();
	await expect.poll(async () => (await reviewOf(page)).remarks.length).toBe(1);
});
