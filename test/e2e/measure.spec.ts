// Times that depend on the Mac's load, for a person to compare. The gate skips them:
// MEASURE=1 pnpm test:e2e measure --workers=1
import { busyRemarks, openBusyPage } from "./busy-page.js";
import { drawArea, expect, LOCAL, startCommentMode, test } from "./extension.js";
import { WHOLE_WINDOW, wholeWindow } from "./whole-window.js";

const SECONDS = 30;

const tell = (line: string) => process.stdout.write(`${line}\n`);

const median = (all: Array<number>) => Math.round(all.sort((a, b) => a - b)[5] ?? 0);

test.skip(process.env["MEASURE"] !== "1", "Only runs with MEASURE=1");

/** Times each callback of the scripts that are added after the page's own. */
const TIMER = `globalThis.spent = [];
globalThis.timeCallbacks = () => {
	const timed = (f) => function (...given) {
		const start = performance.now();
		try { return f.apply(this, given); } finally { spent.push(performance.now() - start); }
	};
	const { requestAnimationFrame: frame, setInterval: every, setTimeout: later, MutationObserver: Observer } = globalThis;
	globalThis.requestAnimationFrame = (f) => frame(timed(f));
	globalThis.setInterval = (f, ms) => every(timed(f), ms);
	globalThis.setTimeout = (f, ms) => later(timed(f), ms);
	globalThis.MutationObserver = class extends Observer { constructor(f) { super(timed(f)); } };
	const add = EventTarget.prototype.addEventListener;
	EventTarget.prototype.addEventListener = function (type, f, options) {
		return add.call(this, type, typeof f === "function" ? timed(f) : f, options);
	};
};`;

for (const presence of ["found", "gone", "alike"] as const) {
	test.describe(presence, () => {
		test.use({ stored: busyRemarks(presence) });

		test(`the time spent on a busy page, remarks ${presence}`, async ({ extension, page }) => {
			test.setTimeout(120_000);
			await page.addInitScript({ content: TIMER });
			await openBusyPage(page);
			await page.evaluate("timeCallbacks()");
			await extension.clickButton();
			await page.waitForTimeout(1500);
			await page.evaluate("spent.length = 0");
			await page.waitForTimeout(SECONDS * 1000);
			const idle = await page.evaluate<Array<number>>("spent.splice(0)");
			for (let turn = 0; turn < 40; turn += 1) {
				await page.mouse.wheel(0, 300);
				await page.waitForTimeout(50);
			}
			const scrolling = await page.evaluate<Array<number>>("spent");
			const share = idle.reduce((sum, each) => sum + each, 0) / SECONDS / 10;
			tell(
				`${presence}: ${share.toFixed(1)}% idle, longest ${Math.max(...idle)} ms idle, ${Math.max(...scrolling)} ms scrolling`,
			);
		});
	});
}

/** Counts the requests that the background script hasn't answered yet. */
const COUNT_UNANSWERED = `{
	globalThis.unanswered = 0;
	const send = toBackground;
	globalThis.toBackground = async (request) => {
		unanswered += 1;
		try { return await send(request); } finally { unanswered -= 1; }
	};
}`;

/** Notes when the comment box can be typed in, and when its screenshot is drawn, after the pointer goes up. */
const WATCH = `globalThis.times = {};
addEventListener("pointerup", () => {
	const mine = globalThis.times;
	const start = performance.now();
	const look = () => {
		const root = document.querySelector("multica-review")?.shadowRoot;
		if (!mine.box && root?.activeElement?.localName === "textarea") mine.box = performance.now() - start;
		const canvas = root?.querySelector(".composer canvas");
		const middle = canvas?.width && canvas.getContext("2d").getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
		if (middle?.data[3]) mine.screenshot = performance.now() - start;
		else setTimeout(look, 5);
	};
	look();
}, { capture: true });`;

test.describe("a comment on an area", () => {
	test.use(WHOLE_WINDOW);

	for (const [name, area] of [
		["small", { height: 200, width: 300, x: 100, y: 100 }],
		["whole", { height: 1331, width: 3198, x: 1, y: 1 }],
	] as const) {
		test(`the wait for a ${name} area`, async ({ extension, page }) => {
			test.setTimeout(120_000);
			const images = await wholeWindow(page);
			const background = page
				.context()
				.pages()
				.find((each) => each !== page);
			// Safari's own encoding is left out: the capture is there at once.
			await background?.evaluate((ready) => {
				browser.tabs.captureVisibleTab = async (_windowId, options) =>
					ready[options?.format ?? "png"];
			}, images);
			await page.addInitScript({ content: WATCH });
			await page.goto(LOCAL);
			await page.evaluate(COUNT_UNANSWERED);
			await extension.clickButton();
			const box = page.getByRole("textbox", { name: "Comment on the area" });
			const tries: Array<{ box: number; screenshot: number }> = [];
			for (let turn = 0; turn < 10; turn += 1) {
				await startCommentMode(page);
				await page.evaluate("times = {}");
				await drawArea(page, area);
				await expect(box).toBeFocused();
				await page.waitForFunction("times.screenshot");
				tries.push(await page.evaluate<{ box: number; screenshot: number }>("times"));
				await page.keyboard.press("Escape");
				await expect(box).toHaveCount(0);
				// The full picture is still being encoded, and would hold up the next try.
				await page.waitForFunction("unanswered === 0");
			}
			tell(
				`${name} area: box ${median(tries.map((each) => each.box))} ms, screenshot ${median(tries.map((each) => each.screenshot))} ms`,
			);
		});
	}
});
