import { expect, test } from "vitest";

import { background, DRAWN, PAGE, TARGET } from "../support/background.js";
import { FakeMultica } from "../support/fake-multica.js";
import { memoryStorage } from "../support/memory-storage.js";

/** The app with one remark that has a screenshot, and a count of the thumbnails that are being made. */
async function appWithPicture() {
	const storage = memoryStorage();
	const making = { beforeEnd: async () => {}, most: 0, now: 0, total: 0 };
	const app = background(storage, new FakeMultica(), async (pngBase64) => {
		making.total += 1;
		making.now += 1;
		making.most = Math.max(making.most, making.now);
		await making.beforeEnd();
		await new Promise((resolve) => {
			setTimeout(resolve);
		});
		making.now -= 1;
		return `small ${pngBase64}`;
	});
	const { remarks } = await app.reviews.addRemark(PAGE, DRAWN);
	const id = remarks[0]?.id ?? "";
	return { ...app, id, making, storage };
}

test("makes a thumbnail once, and leaves the screenshot as it was", async () => {
	const { id, making, restart, reviews } = await appWithPicture();
	expect(making.total).toBe(0);
	expect(await reviews.thumbnail(PAGE, { id })).toBe("small iVBORw0");
	expect(await restart().reviews.thumbnail(PAGE, { id })).toBe("small iVBORw0");
	expect(making.total).toBe(1);
	expect(await reviews.image({ id })).toBe("iVBORw0");
});

test("makes thumbnails one at a time", async () => {
	const { making, reviews } = await appWithPicture();
	await reviews.addRemark(PAGE, DRAWN);
	const { remarks } = await reviews.addRemark(PAGE, DRAWN);
	await Promise.all(remarks.map(({ id }) => reviews.thumbnail(PAGE, { id })));
	expect(making).toMatchObject({ most: 1, total: 3 });
});

test("one that can't be made doesn't hold up the next", async () => {
	const { id, reviews } = await appWithPicture();
	const missing = reviews.thumbnail(PAGE, { id: "gone" });
	const made = reviews.thumbnail(PAGE, { id });
	await expect(missing).rejects.toThrow("This screenshot is missing.");
	expect(await made).toBe("small iVBORw0");
});

test("removes a thumbnail with its deleted remark", async () => {
	const { clock, id, reviews, storage, store } = await appWithPicture();
	await reviews.thumbnail(PAGE, { id });
	expect(await store.thumbnail(id)).toBe("small iVBORw0");
	await reviews.deleteRemark(PAGE, { id });
	clock.now += 10_001;
	await reviews.addRemark(PAGE, DRAWN);
	expect((await storage.getKeys()).filter((key) => key.endsWith(id))).toEqual([]);
});

test("keeps no thumbnail of a remark that was sent while it was made", async () => {
	const { id, making, reviews, storage } = await appWithPicture();
	making.beforeEnd = async () => {
		await reviews.send(PAGE, { ...TARGET, agentName: "Triager" });
	};
	expect(await reviews.thumbnail(PAGE, { id })).toBe("small iVBORw0");
	expect((await storage.getKeys()).filter((key) => key.endsWith(id))).toEqual([]);
});

test("gives a thumbnail that can't be stored", async () => {
	const { id, reviews, storage, store } = await appWithPicture();
	storage.set = () => Promise.reject(new Error("The quota was exceeded"));
	expect(await reviews.thumbnail(PAGE, { id })).toBe("small iVBORw0");
	expect(await store.thumbnail(id)).toBeUndefined();
});
