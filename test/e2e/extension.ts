import { readFile } from "node:fs/promises";

import { test as base } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";

import type { Request, TurnedOff } from "../../src/shared/messages.js";
import { FakeMultica } from "../support/fake-multica.js";

export { expect } from "@playwright/test";

const BACKGROUND_PAGE = "https://extension.example/";
const TAB_ID = 1;
const WINDOW_ID = 5;

/** The built extension, running in WebKit with stand-ins for Safari's API and for Multica. */
export class Extension {
	readonly multica = new FakeMultica();
	/** Whether the page's tab is the front one in its window. */
	tabIsActive = true;
	/** The id that messages from the page's script carry. */
	senderId = "extension";
	private readonly injections: Array<Promise<unknown>> = [];
	private readonly background: Page;
	private readonly page: Page;

	private constructor(background: Page, page: Page) {
		this.background = background;
		this.page = page;
	}

	static async start(context: BrowserContext, page: Page): Promise<Extension> {
		const background = await context.newPage();
		const extension = new Extension(background, page);
		const content = await readFile("dist/content.js", "utf8");
		const standInSource = await readFile("test/e2e/browser-stand-in.js", "utf8");

		await background.exposeFunction("toNative", (message: { op: "workspaces" }) =>
			extension.multica.sendNativeMessage("", message),
		);
		await background.exposeFunction("toContent", (message: TurnedOff) =>
			page.evaluate((received) => {
				standIn.onMessage.emit(received);
			}, message),
		);
		await background.exposeFunction("injectContent", () => {
			const injection = page.evaluate(content);
			extension.injections.push(injection);
			return injection;
		});
		await background.exposeFunction("captureWindow", async (windowId?: number) => {
			if (windowId !== WINDOW_ID) {
				throw new Error("Captured another window");
			}
			const image = await page.screenshot({ scale: "device" });
			return `data:image/png;base64,${image.toString("base64")}`;
		});
		await background.exposeFunction("getTab", () => extension.tab());
		await page.exposeFunction("toBackground", (message: Request) =>
			background.evaluate(([received, sender]) => standIn.onMessage.emit(received, sender)[0], [
				message,
				{ id: extension.senderId, tab: extension.tab() },
			] as const),
		);
		await page.addInitScript({ content: `${standInSource}\ninstallContentBrowser();` });

		// A secure address, since the background script runs in a secure context in Safari too.
		await background.route(BACKGROUND_PAGE, (route) => route.fulfill({ body: "" }));
		await background.goto(BACKGROUND_PAGE);
		await background.evaluate(`${standInSource}\ninstallBackgroundBrowser();`);
		await background.evaluate(await readFile("dist/background.js", "utf8"));
		await page.bringToFront();

		page.on("load", () => {
			void extension.reportLoaded();
		});
		return extension;
	}

	/** Clicks the extension's button in Safari's toolbar. */
	async clickButton(): Promise<void> {
		await this.emit("onClicked", this.tab());
	}

	/** Tells the background script that the tab finished loading, as Safari does. */
	async reportLoaded(): Promise<void> {
		await this.emit("onUpdated", TAB_ID, { status: "complete" }, this.tab());
	}

	/** Tells the background script that the tab was closed. */
	async reportClosed(): Promise<void> {
		await this.emit("onRemoved", TAB_ID);
	}

	private tab() {
		return { active: this.tabIsActive, id: TAB_ID, url: this.page.url(), windowId: WINDOW_ID };
	}

	/** Emits an event, then waits for the script it may have added, so a test can also check for none. */
	private async emit(
		event: "onClicked" | "onRemoved" | "onUpdated",
		...values: Array<unknown>
	): Promise<void> {
		await this.background.evaluate(
			async ([name, received]) => {
				standIn[name].emit(...received);
				// The stand-ins answer in microtasks, so by the next task the script has been asked for.
				await new Promise((resolve) => {
					setTimeout(resolve);
				});
			},
			[event, values] as const,
		);
		await Promise.all(this.injections);
	}
}

export const test = base.extend<{ extension: Extension }>({
	extension: async ({ context, page }, use) => {
		await use(await Extension.start(context, page));
	},
});
