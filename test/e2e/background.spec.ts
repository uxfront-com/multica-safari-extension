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
