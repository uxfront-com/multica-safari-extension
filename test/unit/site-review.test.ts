import { expect, test } from "vitest";

import {
	background,
	DESTINATION,
	DRAWN,
	OTHER_PAGE,
	PAGE,
	TARGET,
	TEXT,
} from "../support/background.js";

test("remarks on 2 pages give 1 chat and 1 message with 2 page sections", async () => {
	const { multica, reviews } = background();
	await reviews.addRemark(PAGE, { ...TEXT, comment: "One" });
	await reviews.addRemark(OTHER_PAGE, { ...DRAWN, comment: "Two", title: "Checkout" });
	const view = await reviews.addRemark(PAGE, { ...DRAWN, comment: "Three" });
	expect(view.remarks.map(({ address, comment }) => [address, comment])).toEqual([
		[PAGE, "One"],
		[OTHER_PAGE, "Two"],
		[PAGE, "Three"],
	]);
	expect(view.titles).toEqual({ [OTHER_PAGE]: "Checkout", [PAGE]: "Your cart" });

	const sent = await reviews.send(OTHER_PAGE, DESTINATION);
	expect(sent).toMatchObject({ address: OTHER_PAGE, remarks: [], titles: {} });
	expect(multica.requestsFor("createChat")).toEqual([
		{ ...TARGET, op: "createChat", title: "Review of https://shop.example" },
	]);
	expect(multica.requestsFor("sendMessage")).toHaveLength(1);
	expect(multica.requestsFor("upload").map(({ name }) => name)).toEqual([
		"remark-2.png",
		"remark-3.png",
	]);
	const content = multica.requestsFor("sendMessage")[0]?.content ?? "";
	expect(content).toContain("I reviewed 2 pages of a site and left 3 remarks.");
	// Each remark is under its page, with the number it has in the interface.
	const order = [
		`## Page: <${PAGE}>`,
		"### Remark 1",
		"> One",
		"### Remark 3",
		"`remark-3.png`",
		"> Three",
		`## Page: <${OTHER_PAGE}>`,
		"### Remark 2",
		"`remark-2.png`",
		"> Two",
	].map((part) => content.indexOf(part));
	expect(order).not.toContain(-1);
	expect(order).toEqual([...order].sort((one, other) => one - other));
});

test("each page sees the whole site's remarks, and only its own address", async () => {
	const { reviews } = background();
	await reviews.addRemark(PAGE, TEXT);
	expect(await reviews.review(OTHER_PAGE)).toMatchObject({
		address: OTHER_PAGE,
		remarks: [{ address: PAGE }],
	});
});

test("two pages adding at once lose no remark", async () => {
	const { reviews } = background();
	await Promise.all(
		Array.from({ length: 50 }, (_, index) =>
			reviews.addRemark(index % 2 === 0 ? PAGE : OTHER_PAGE, DRAWN),
		),
	);
	expect((await reviews.review(PAGE)).remarks).toHaveLength(50);
});

test("keeps a title only while its page has remarks", async () => {
	const { clock, reviews } = background();
	const { remarks } = await reviews.addRemark(PAGE, TEXT);
	await reviews.deleteRemark(PAGE, { id: remarks[0]?.id ?? "" });
	clock.now += 60_000;
	expect((await reviews.addRemark(OTHER_PAGE, TEXT)).titles).toEqual({ [OTHER_PAGE]: "Your cart" });
});
