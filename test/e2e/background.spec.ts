import type { PageView } from "../../src/shared/messages.js";
import { expect, test } from "./extension.js";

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
			const image = await page.evaluate(async () => {
				const reply = await toBackground<string>({
					area: { height: 80, width: 120, x: 40, y: 400 },
					type: "capture",
					viewportWidth: innerWidth,
				});
				if (!reply.ok) {
					throw new Error(reply.message);
				}
				const picture = new Image();
				picture.src = `data:image/png;base64,${reply.value}`;
				await picture.decode();
				const canvas = document.createElement("canvas");
				canvas.width = picture.width;
				canvas.height = picture.height;
				const context = canvas.getContext("2d");
				context?.drawImage(picture, 0, 0);
				const pixels = context?.getImageData(0, 0, picture.width, picture.height).data ?? [];
				const colors = new Set<string>();
				for (let at = 0; at < pixels.length; at += 4) {
					colors.add([pixels[at], pixels[at + 1], pixels[at + 2]].join(","));
				}
				return { colors: [...colors], height: picture.height, width: picture.width };
			});
			expect(image).toEqual({ colors: ["255,0,0"], height: 80 * scale, width: 120 * scale });
		});
	});
}

test("sends a review from a page to Multica", async ({ extension, page }) => {
	await page.goto(LOCAL);
	const view = await page.evaluate(async () => {
		await toBackground({
			after: "",
			before: "",
			comment: "Old",
			quote: "2 for 1",
			type: "addText",
		});
		return toBackground({
			agentId: "agent-1",
			projectId: "project-1",
			type: "send",
			workspaceId: "workspace-1",
		});
	});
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

test("captures a whole screen of detail", async ({ extension, page }) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	const length = await page.evaluate(async () => {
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
		const reply = await toBackground<string>({
			area: { height: innerHeight, width: innerWidth, x: 0, y: 0 },
			type: "capture",
			viewportWidth: innerWidth,
		});
		return reply.ok ? reply.value.length : reply.message;
	});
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
	await ask({ after: "", before: "", comment: "Old", quote: "2 for 1", type: "addText" });
	const added = await ask<PageView>({ comment: "Logo", pngBase64: "iVBORw0", type: "addArea" });
	const [text, area] = added.remarks.map((remark) => remark.id);
	const edited = await ask({ comment: "New", id: text, type: "editRemark" });
	const image = await ask({ id: area, type: "image" });
	await ask({ id: area, type: "deleteRemark" });
	const startedOver = await ask({ type: "startOver" });
	const left = await ask({ type: "page" });
	const targets = await ask({ type: "targets", workspaceId: "workspace-1" });

	expect({ edited, image, left, startedOver, targets }).toMatchObject({
		edited: { address: LOCAL, remarks: [{ comment: "New" }, { comment: "Logo" }] },
		image: "iVBORw0",
		left: { remarks: [{ comment: "New" }] },
		startedOver: { send: { phase: "idle" } },
		targets: { agents: [{ id: "agent-1" }], projects: [{ id: "project-1" }] },
	});
	expect(extension.multica.requestsFor("targets")).toHaveLength(1);
});
