import { commentOnText, expect, LOCAL, selectText, test } from "./extension.js";

test("a whole review works from the keyboard", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await selectText(page, "#offer", "2 for 1");
	await page.keyboard.press("Alt+KeyC");
	await page.keyboard.type("Wrong price");
	await page.keyboard.press("Meta+Enter");
	await expect(page.getByRole("button", { name: "Remarks 1" })).toBeFocused();

	await page.keyboard.press("ArrowRight");
	await expect(page.getByRole("button", { name: "Send", exact: true })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("region", { name: "Send" })).toBeFocused();
	const workspace = page.getByRole("combobox", { name: "Workspace" });
	await expect(workspace).toBeVisible();
	await workspace.focus();
	await page.keyboard.type("Studio");
	await workspace.selectOption("Studio");
	await expect(workspace).toBeFocused();
	const send = page.getByRole("button", { name: "Send 1 remark" });
	await expect(send).toBeEnabled();
	await send.focus();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("button", { name: "Send", exact: true })).toBeFocused();
});

test("the arrow keys go round the toolbar", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await page.getByRole("button", { name: "Comment on an area" }).focus();
	await page.keyboard.press("ArrowLeft");
	await expect(page.getByRole("button", { name: "Turn off review mode" })).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByRole("button", { name: "Comment on an area" })).toBeFocused();
});

test("shows the focus", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	const area = page.getByRole("button", { name: "Comment on an area" });
	await area.focus();
	await page.keyboard.press("ArrowRight");
	await expect(page.getByRole("button", { name: "Remarks 0" })).toHaveCSS("outline-width", "3px");
	await expect(area).toHaveCSS("outline-style", "none");
});

test("moves only when the system allows it", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	const sheet = page.getByRole("region", { name: "Remarks" });
	for (const [reducedMotion, name] of [
		["no-preference", "arrive"],
		["reduce", "none"],
	] as const) {
		await page.emulateMedia({ reducedMotion });
		await page.getByRole("button", { name: "Remarks 0" }).click();
		await expect(sheet).toHaveCSS("animation-name", name);
		await page.getByRole("button", { name: "Remarks 0" }).click();
	}
});

for (const colorScheme of ["light", "dark"] as const) {
	test(`text stands out enough in ${colorScheme}`, async ({ extension, page }) => {
		await page.emulateMedia({ colorScheme });
		await page.goto(LOCAL);
		await extension.clickButton();
		await commentOnText(page, "2 for 1", "Wrong price");
		await page.getByRole("button", { name: "Remarks 1" }).click();
		const ratios = await page.locator(".layer").evaluate((layer) => {
			const styles = getComputedStyle(layer);
			const luminance = (name: string) => {
				const canvas = document.createElement("canvas").getContext("2d");
				if (!canvas) {
					throw new Error("No canvas");
				}
				canvas.fillStyle = styles.getPropertyValue(name);
				canvas.fillRect(0, 0, 1, 1);
				const [red = 0, green = 0, blue = 0] = [...canvas.getImageData(0, 0, 1, 1).data].map(
					(value) => {
						const part = value / 255;
						return part <= 0.04 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
					},
				);
				return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
			};
			return [
				["--ink", "--sheet"],
				["--ink", "--wash"],
				["--soft", "--sheet"],
				["--pencil", "--sheet"],
				["--pencil", "--wash"],
				["--alarm", "--sheet"],
				["--on-pencil", "--pencil"],
			].map(([one = "", other = ""]) => {
				const pair = [luminance(one), luminance(other)];
				return (Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05);
			});
		});
		for (const ratio of ratios) {
			expect(ratio).toBeGreaterThanOrEqual(4.5);
		}
	});
}

test("a page's own rules and focus trap leave the interface alone", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await page.evaluate(() => {
		const styles = document.createElement("style");
		styles.textContent =
			"* { font-size: 40px !important; color: lime !important } multica-review { display: none !important; opacity: 0 !important }";
		document.head.append(styles);
		document.addEventListener("focusin", () =>
			document.querySelector<HTMLElement>("#buy")?.focus(),
		);
	});
	await extension.clickButton();
	const area = page.getByRole("button", { name: "Comment on an area" });
	await expect(area).toBeVisible();
	await expect(area).toHaveCSS("font-size", "14px");
	await expect(page.locator("multica-review")).toHaveCSS("opacity", "1");
	await selectText(page, "#offer", "2 for 1");
	await page.keyboard.press("Alt+KeyC");
	await expect(page.getByRole("textbox", { name: "Comment on the selected text" })).toBeFocused();
});

test("the whole toolbar fits a window 320 pixels wide", async ({ extension, page }) => {
	await page.setViewportSize({ height: 600, width: 320 });
	await page.goto(LOCAL);
	await extension.clickButton();
	for (const button of await page.getByRole("toolbar").getByRole("button").all()) {
		await expect(button).toBeInViewport({ ratio: 1 });
	}
});
