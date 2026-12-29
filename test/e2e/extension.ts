import { readFile } from "node:fs/promises";

import { expect, test as base } from "@playwright/test";
import type { BrowserContext, Locator, Page, Route } from "@playwright/test";
import type { ExtensionTypes } from "webextension-polyfill";

import type {
	Area,
	PageMessage,
	Request,
	RequestType,
	Requests,
	SiteView,
} from "../../src/shared/messages.js";
import { FakeMultica } from "../support/fake-multica.js";

export { expect } from "@playwright/test";

interface Point {
	x: number;
	y: number;
}

const BACKGROUND_PAGE = "https://extension.example/";
export const LOCAL = "http://localhost:4319/article.html";
export const PARTS = "http://localhost:4319/parts.html";
export const SECURE = "https://shop.example/article.html";
const TAB_ID = 1;
const WINDOW_ID = 5;

/** The built extension, running in WebKit with stand-ins for Safari's API and for Multica. */
export class Extension {
	readonly multica = new FakeMultica();
	/** Whether the page's tab is the front one in its window. */
	tabIsActive = true;
	/** What Safari's captures come as. A PNG by default, so the tests can compare exact colors. */
	captureType: "jpeg" | "png" = "png";
	/** What the last capture was asked to come as. */
	askedFormat: ExtensionTypes.ImageDetails | undefined;
	/** The id that messages from the page's script carry. */
	senderId = "extension";
	/** Runs while Safari takes a capture. */
	duringCapture: () => Promise<void> = async () => {};
	private readonly injections: Array<Promise<unknown>> = [];
	private readonly background: Page;
	private readonly page: Page;

	private constructor(background: Page, page: Page) {
		this.background = background;
		this.page = page;
	}

	static async start(
		context: BrowserContext,
		page: Page,
		storage: { isFull: boolean; stored: object },
	): Promise<Extension> {
		const background = await context.newPage();
		const extension = new Extension(background, page);
		const content = await readFile("dist/content.js", "utf8");
		const standInSource = await readFile("test/e2e/browser-stand-in.js", "utf8");

		await background.exposeFunction("toNative", (message: { op: "workspaces" }) =>
			extension.multica.sendNativeMessage("", message),
		);
		await background.exposeFunction("toContent", (message: PageMessage) =>
			page.evaluate((received) => {
				standIn.onMessage.emit(received);
			}, message),
		);
		await background.exposeFunction("injectContent", () => {
			const injection = page.evaluate(content);
			extension.injections.push(injection);
			return injection;
		});
		await background.exposeFunction(
			"captureWindow",
			async (windowId?: number, format?: ExtensionTypes.ImageDetails) => {
				if (windowId !== WINDOW_ID) {
					throw new Error("Captured another window");
				}
				extension.askedFormat = format;
				await extension.duringCapture();
				const type = extension.captureType;
				const quality = type === "jpeg" ? { quality: 95 } : {};
				const image = await page.screenshot({ scale: "device", type, ...quality });
				return `data:image/${type};base64,${image.toString("base64")}`;
			},
		);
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
		await background.evaluate(
			`${standInSource}\ninstallBackgroundBrowser(${JSON.stringify(storage)});`,
		);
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

	/** Chooses "Comment on this" in the menu of a right-click. */
	async chooseMenuItem(selectionText?: string): Promise<void> {
		await this.emit("onMenuClicked", { menuItemId: "comment-on-this", selectionText }, this.tab());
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
		event: "onClicked" | "onMenuClicked" | "onRemoved" | "onUpdated",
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

/** A remark on some text, as the page's script sends it. */
export const TEXT_REQUEST: { type: "addRemark" } & Requests["addRemark"]["input"] = {
	comment: "Old",
	environment: {
		browser: "Safari 27.0",
		colorScheme: "light",
		pixelRatio: 2,
		viewportHeight: 720,
		viewportWidth: 1280,
	},
	subject: { after: "", before: "", kind: "text", quote: "2 for 1" },
	title: "Spring offer",
	type: "addRemark",
};

/** Lets the tests see inside the interface, which is closed to every page. */
const OPEN_ROOTS = `{
	const attach = Element.prototype.attachShadow;
	Element.prototype.attachShadow = function () {
		return attach.call(this, { mode: "open" });
	};
}`;

export const test = base.extend<{
	extension: Extension;
	rootIsClosed: boolean;
	/** What the extension stored before it starts. */
	stored: object;
	/** Whether nothing more can be stored. */
	storageIsFull: boolean;
}>({
	storageIsFull: [false, { option: true }],
	stored: [{}, { option: true }],
	rootIsClosed: [false, { option: true }],
	extension: async ({ context, page, rootIsClosed, storageIsFull, stored }, use) => {
		if (!rootIsClosed) {
			await page.addInitScript({ content: OPEN_ROOTS });
		}
		await use(await Extension.start(context, page, { isFull: storageIsFull, stored }));
	},
});

/** Serves the article at `SECURE`, with the strictest policy a page can set for styles and scripts of its own. */
export async function serveSecurely(page: Page): Promise<void> {
	const body = await readFile("test/pages/article.html", "utf8");
	await page.route("https://shop.example/**", (route: Route) =>
		route.fulfill({
			body,
			contentType: "text/html",
			headers: { "Content-Security-Policy": "default-src 'none'" },
		}),
	);
}

/** Selects some text inside an element, as a person would. */
export async function selectText(page: Page, selector: string, text: string): Promise<void> {
	await page.locator(selector).evaluate((element, words) => {
		const node = element.firstChild;
		const at = node?.textContent?.indexOf(words) ?? -1;
		if (!node || at === -1) {
			throw new Error(`No "${words}" to select`);
		}
		getSelection()?.setBaseAndExtent(node, at, node, at + words.length);
	}, text);
}

/** Opens a comment on the selected text with its shortcut, and waits until it can be typed in. */
export async function quoteWithKey(page: Page): Promise<void> {
	await page.keyboard.press("Alt+KeyC");
	await expect(page.getByRole("textbox", { name: "Comment on the selected text" })).toBeFocused();
}

/** Comments on some text, through the interface. */
export async function commentOnText(page: Page, words: string, comment: string): Promise<void> {
	await selectText(page, "#offer", words);
	await page.getByRole("button", { name: /^Comment ⌥C/ }).click();
	await page.getByRole("textbox", { name: "Comment on the selected text" }).fill(comment);
	await page.getByRole("button", { name: "Save" }).click();
	await page
		.getByRole("textbox", { name: "Comment on the selected text" })
		.waitFor({ state: "detached" });
}

/** The toolbar's button that turns comment mode on and off. */
export const commentToggle = (page: Page) =>
	page.getByRole("button", { exact: true, name: "Comment" });

/** What covers the page in comment mode. */
export const cover = (page: Page) => page.getByRole("application", { name: "Comment mode" });

export async function startCommentMode(page: Page): Promise<void> {
	if ((await commentToggle(page).getAttribute("aria-pressed")) === "false") {
		await commentToggle(page).click();
	}
	await cover(page).waitFor();
}

/** Presses a letter shortcut, once the extension knows that letters are on. */
export async function pressLetter(page: Page, letter: "c" | "r"): Promise<void> {
	await expect(commentToggle(page)).toHaveAttribute("aria-keyshortcuts", "C Alt+C");
	await page.keyboard.press(letter);
}

export async function drag(page: Page, from: Point, to: Point): Promise<void> {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
	await page.mouse.move(to.x, to.y);
	await page.mouse.up();
}

/** Draws an area with the mouse, in what's on screen. Shift makes it an area over text too. */
export async function drawArea(page: Page, { height, width, x, y }: Area): Promise<void> {
	await startCommentMode(page);
	await page.keyboard.down("Shift");
	await drag(page, { x, y }, { x: x + width, y: y + height });
	await page.keyboard.up("Shift");
}

export async function commentOnArea(page: Page, area: Area, comment: string): Promise<void> {
	await drawArea(page, area);
	await page.getByRole("textbox", { name: "Comment on the area" }).fill(comment);
	await page.getByRole("button", { name: "Save" }).click();
	await page.getByRole("textbox", { name: "Comment on the area" }).waitFor({ state: "detached" });
	await commentToggle(page).click();
}

/** Comments on an element with a click in comment mode, and leaves the mode on. */
export async function commentOnElement(
	page: Page,
	selector: string,
	comment: string,
): Promise<void> {
	await startCommentMode(page);
	const { height, width, x, y } = await boxOf(page, selector);
	await page.mouse.click(x + width / 2, y + height / 2);
	await page.getByRole("textbox", { name: "Comment on the element" }).fill(comment);
	await page.keyboard.press("Meta+Enter");
	await page
		.getByRole("textbox", { name: "Comment on the element" })
		.waitFor({ state: "detached" });
}

/** The button that opens the choices of where a review goes. */
export const changeButton = (page: Page) =>
	page.getByRole("button", { exact: true, name: "Change" });

/** The sheet that Change opens. */
export const sendSheet = (page: Page) => page.getByRole("region", { name: "Send" });

/** Chooses where the site's reviews go, and leaves the choices open. */
export async function chooseWorkspace(page: Page, name: "Lab" | "Studio"): Promise<void> {
	await changeButton(page).click();
	await page.getByRole("combobox", { name: "Workspace" }).selectOption(name);
	await expect(page.getByRole("combobox", { name: "Agent" })).not.toHaveValue("");
}

export const PHONE = { height: 844, width: 390 };

/** Changes the window's size, and waits until it's drawn: without a window, WebKit keeps the styles of before. */
export async function resize(page: Page, size: { height: number; width: number }): Promise<void> {
	await page.setViewportSize(size);
	await page.screenshot();
}

/** Whether nothing lies over a part of the interface, and all of it is in the window. */
export function isUncovered(part: Locator): Promise<boolean> {
	return part.evaluate((element) => {
		const { bottom, left, right, top } = element.getBoundingClientRect();
		const root = document.querySelector("multica-review")?.shadowRoot;
		const points = [left + 2, (left + right) / 2, right - 2].map((x) => [x, (top + bottom) / 2]);
		return (
			root !== null &&
			root !== undefined &&
			top >= 0 &&
			bottom <= innerHeight &&
			points.every(([x = 0, y = 0]) => element.contains(root.elementFromPoint(x, y)))
		);
	});
}

export async function boxOf(page: Page, selector: string) {
	const box = await page.locator(selector).boundingBox();
	if (!box) {
		throw new Error(`${selector} isn't on the page`);
	}
	return box;
}

/** Captures a part of the window as the content script does, and gives its full picture in base64. */
export async function capturePicture(page: Page, area: Area): Promise<string> {
	const reply = await page.evaluate(async (part) => {
		const taken = await toBackground<{ captureId: string }>({
			area: part,
			type: "capture",
			viewportWidth: innerWidth,
		});
		return taken.ok
			? toBackground<string>({ captureId: taken.value.captureId, type: "picture" })
			: taken;
	}, area);
	if (!reply.ok) {
		throw new Error(reply.message);
	}
	return reply.value;
}

/** Everything the site's review holds. */
export async function reviewOf(page: Page): Promise<SiteView> {
	const reply = await page.evaluate(() => toBackground<SiteView>({ type: "review" }));
	if (!reply.ok) {
		throw new Error(reply.message);
	}
	return reply.value;
}

/** The words the interface marks on the page, by the kind of mark. */
export async function markedText(
	page: Page,
): Promise<{ current: Array<string>; marks: Array<string> }> {
	const [current = [], marks = []] = await page.evaluate(() =>
		["multica-review-current", "multica-review"].map((name) =>
			[...(CSS.highlights.get(name) ?? [])].map(
				(range) =>
					range.startContainer.textContent?.slice(range.startOffset, range.endOffset) ?? "",
			),
		),
	);
	return { current, marks };
}

/** Changes how the background script's answers to one type of request reach the page's script. */
export async function interceptAnswers(
	page: Page,
	type: RequestType,
	{ delay = 0, failure }: { delay?: number; failure?: string },
): Promise<void> {
	await page.evaluate(
		([requestType, wait, message]) => {
			const send = toBackground;
			Object.assign(globalThis, {
				toBackground: async (request: Partial<Request>) => {
					if (request.type !== requestType) {
						return send(request);
					}
					if (message !== undefined) {
						return { code: "test", message, ok: false };
					}
					const answer = await send(request);
					await new Promise((resolve) => {
						setTimeout(resolve, wait);
					});
					return answer;
				},
			});
		},
		[type, delay, failure] as const,
	);
}
