import type { SiteView } from "../../src/shared/messages.js";
import { TEXT_REQUEST, capturePicture, expect, test } from "./extension.js";
import { pixelsOf } from "./pixels.js";

const LOCAL = "http://localhost:4319/article.html";

for (const scale of [1, 2]) {
	test.describe(`at scale ${scale}`, () => {
		test.use({ deviceScaleFactor: scale });

		test("captures exactly the area, on a scrolled page", async ({ extension, page }) => {
			await page.goto(LOCAL);
			await page.evaluate(() => {
				const target = document.createElement("div");
				target.style.cssText =
					"position:absolute; left:40px; top:900px; width:120px; height:80px; background:rgb(255,0,0)";
				document.body.append(target);
				scrollTo(0, 500);
			});
			await extension.clickButton();
			const image = await capturePicture(page, { height: 80, width: 120, x: 40, y: 400 });
			expect(await pixelsOf(page, image)).toEqual({
				colors: ["255,0,0"],
				height: 80 * scale,
				width: 120 * scale,
			});
		});
	});
}

test("sends a review from a page to Multica", async ({ extension, page }) => {
	await page.goto(LOCAL);
	const view = await page.evaluate(async (request) => {
		await toBackground(request);
		return toBackground({
			agentId: "agent-1",
			agentName: "Triager",
			projectId: "project-1",
			type: "send",
			workspaceId: "workspace-1",
		});
	}, TEXT_REQUEST);
	expect(view).toMatchObject({ ok: true, value: { remarks: [], send: { phase: "sent" } } });
	expect([...extension.multica.held.values()][0]?.content).toContain(`Page: <${LOCAL}>`);
});

test("refuses a request it doesn't know", async ({ extension, page }) => {
	await page.goto(LOCAL);
	for (const message of [
		"{}",
		'{"type":"toString"}',
		'{"type":"readToken"}',
		'{"op":"workspaces"}',
	]) {
		expect(await page.evaluate(`toBackground(${message})`)).toMatchObject({
			code: "not_allowed",
			ok: false,
		});
	}
	expect(extension.multica.requests).toEqual([]);
});

test("answers only the extension's own scripts", async ({ extension, page }) => {
	await page.goto(LOCAL);
	extension.senderId = "another-extension";
	const refused = await page.evaluate(() => toBackground({ type: "workspaces" }));
	expect(refused).toMatchObject({ code: "not_allowed", ok: false });
	expect(extension.multica.requests).toEqual([]);

	extension.senderId = "extension";
	expect(await page.evaluate(() => toBackground({ type: "workspaces" }))).toMatchObject({
		ok: true,
	});
});

test("refuses a capture once another tab came to the front", async ({ extension, page }) => {
	await page.goto(LOCAL);
	extension.tabIsActive = false;
	const reply = await page.evaluate(() =>
		toBackground({
			area: { height: 10, width: 10, x: 0, y: 0 },
			type: "capture",
			viewportWidth: innerWidth,
		}),
	);
	expect(reply).toMatchObject({ code: "tab_changed", ok: false });
});

test("asks Safari for a JPEG, which it encodes faster, and gives a PNG", async ({
	extension,
	page,
}) => {
	extension.captureType = "jpeg";
	await page.goto(LOCAL);
	const image = await capturePicture(page, { height: 10, width: 10, x: 0, y: 0 });
	expect(extension.askedFormat).toEqual({ format: "jpeg", quality: 95 });
	expect(image).toMatch(/^iVBORw0KGgo/);
});

test("gives a capture's picture once, and only the last capture's", async ({ extension, page }) => {
	await page.goto(LOCAL);
	const capture = async () => {
		const reply = await page.evaluate(() =>
			toBackground<{ captureId: string }>({
				area: { height: 10, width: 10, x: 0, y: 0 },
				type: "capture",
				viewportWidth: innerWidth,
			}),
		);
		return reply.ok ? reply.value.captureId : "";
	};
	const read = (captureId: string) =>
		page.evaluate(async (id) => {
			const size = { height: 5, width: 5 };
			const replies = [
				await toBackground({ captureId: id, size, type: "preview" }),
				await toBackground({ captureId: id, type: "picture" }),
			];
			return replies.map((reply) => (reply.ok ? "read" : reply.code));
		}, captureId);
	const gone = ["capture_failed", "capture_failed"];
	const first = await capture();
	const second = await capture();
	expect(await read(first)).toEqual(gone);
	expect(await read(second)).toEqual(["read", "read"]);
	expect(await read(second)).toEqual(gone);

	const third = await capture();
	await extension.reportClosed();
	expect(await read(third)).toEqual(gone);
});

test("closes each image it decodes", async ({ extension, page }) => {
	const background = page
		.context()
		.pages()
		.find((each) => each !== page);
	await background?.evaluate(`{
		globalThis.images = { closed: 0, decoded: 0 };
		const decode = createImageBitmap;
		globalThis.createImageBitmap = (...given) => {
			images.decoded += 1;
			return decode(...given);
		};
		const { close } = ImageBitmap.prototype;
		ImageBitmap.prototype.close = function () {
			images.closed += 1;
			close.call(this);
		};
	}`);
	await page.goto(LOCAL);
	await extension.clickButton();
	const pngBase64 = await capturePicture(page, { height: 10, width: 10, x: 0, y: 0 });
	await page.evaluate(
		async ([request, image]) => {
			const added = await toBackground<SiteView>({ ...request, pngBase64: image });
			const [remark] = added.ok ? added.value.remarks : [];
			await toBackground({ id: remark?.id ?? "", type: "thumbnail" });
		},
		[TEXT_REQUEST, pngBase64] as const,
	);
	expect(await background?.evaluate("images")).toEqual({ closed: 2, decoded: 2 });
});

test("says that a capture can't be read, and holds up nothing after it", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	const area = { height: 10, width: 10, x: 0, y: 0 };
	const background = page
		.context()
		.pages()
		.find((each) => each !== page);
	await background?.evaluate(() => {
		const { captureVisibleTab } = browser.tabs;
		browser.tabs.captureVisibleTab = async () => {
			browser.tabs.captureVisibleTab = captureVisibleTab;
			return "data:image/jpeg;base64,AAAA";
		};
	});
	await expect(capturePicture(page, area)).rejects.toThrow(/\S/);
	expect(await capturePicture(page, area)).toMatch(/^iVBORw0KGgo/);
});

test("captures a whole screen of detail", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await page.evaluate(() => {
		const canvas = document.createElement("canvas");
		canvas.width = innerWidth;
		canvas.height = innerHeight;
		canvas.style.cssText = "position:fixed; inset:0";
		const context = canvas.getContext("2d");
		// Random pixels don't compress, so the PNG is as large as a detailed page's.
		const noise = new ImageData(innerWidth, innerHeight);
		for (let at = 0; at < noise.data.length; at += 1) {
			noise.data[at] = at % 4 === 3 ? 255 : Math.random() * 256;
		}
		context?.putImageData(noise, 0, 0);
		document.body.append(canvas);
	});
	const { height, width } = page.viewportSize() ?? { height: 0, width: 0 };
	const { length } = await capturePicture(page, { height, width, x: 0, y: 0 });
	expect(length).toBeGreaterThan(1_000_000);
});

test("answers every request about remarks and targets", async ({ extension, page }) => {
	await page.goto(LOCAL);
	const ask = async <T>(message: Parameters<typeof toBackground>[0]) => {
		const reply = await page.evaluate((sent) => toBackground<T>(sent), message);
		if (!reply.ok) {
			throw new Error(reply.message);
		}
		return reply.value;
	};
	await ask(TEXT_REQUEST);
	const added = await ask<SiteView>({
		...TEXT_REQUEST,
		comment: "Logo",
		pngBase64: "iVBORw0",
		subject: { area: { height: 80, width: 120, x: 40, y: 900 }, kind: "area" },
	});
	const [text, area] = added.remarks.map((remark) => remark.id);
	const edited = await ask({ comment: "New", id: text, type: "editRemark" });
	const image = await ask({ id: area, type: "image" });
	await ask({ id: area, type: "deleteRemark" });
	const left = await ask({ type: "review" });
	const restored = await ask({ id: area, type: "restoreRemark" });
	const startedOver = await ask({ type: "startOver" });
	const targets = await ask({ type: "targets", workspaceId: "workspace-1" });
	const sendTarget = await ask({ type: "sendTarget" });
	const draft = { comment: "Half", remarkId: text, subject: TEXT_REQUEST.subject };
	await ask({ draft, type: "keepDraft" });
	const kept = await ask({ type: "draft" });
	await ask({ draft: null, type: "keepDraft" });
	const removed = await ask({ type: "draft" });
	const saved = await ask({ side: "left", type: "saveSettings" });
	const settings = await ask({ type: "settings" });

	expect({ edited, image, left, restored, startedOver, targets }).toMatchObject({
		edited: { address: LOCAL, remarks: [{ comment: "New" }, { comment: "Logo" }] },
		image: "iVBORw0",
		left: { remarks: [{ comment: "New" }] },
		restored: { remarks: [{ comment: "New" }, { comment: "Logo", picture: "whole" }] },
		startedOver: { send: { phase: "idle" } },
		targets: { agents: [{ id: "agent-1" }], projects: [{ id: "project-1" }] },
	});
	expect({ kept, removed, sendTarget }).toEqual({ kept: draft, removed: null, sendTarget: null });
	expect(settings).toEqual({
		isFolded: true,
		letterKeys: true,
		shortcut: "MacCtrl+Shift+R",
		side: "left",
		toolbar: "center",
	});
	expect(saved).toEqual(settings);
	expect(extension.multica.requestsFor("targets")).toHaveLength(1);
});
