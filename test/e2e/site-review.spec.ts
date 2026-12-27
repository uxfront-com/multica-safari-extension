import {
	LOCAL,
	chooseWorkspace,
	commentOnElement,
	commentOnText,
	commentToggle,
	expect,
	sendSheet,
	test,
} from "./extension.js";

const SECOND = `${LOCAL}?page=2`;

test("the panel groups the site's remarks by page, and one send carries them all", async ({
	extension,
	page,
}) => {
	await page.goto(LOCAL);
	await extension.clickButton();
	await commentOnText(page, "2 for 1", "Wrong price");
	await page.goto(SECOND);
	await commentOnText(page, "Sunday", "Which one?");
	await page.goto(LOCAL);
	await commentOnElement(page, "#buy", "Too small");
	await commentToggle(page).click();

	await page.getByRole("button", { name: "Remarks 3" }).click();
	const groups = page.getByRole("region", { name: "Remarks" }).getByRole("group");
	await expect(groups).toHaveCount(2);
	const listed = await groups.evaluateAll((all) =>
		all.map((group) =>
			[...group.querySelectorAll<HTMLElement>("li")].map(
				(item) => `${item.dataset["number"]} ${item.querySelector(".comment")?.textContent}`,
			),
		),
	);
	// This page comes first, and each remark has the number that the agent gets.
	expect(listed).toEqual([["1 Wrong price", "3 Too small"], ["2 Which one?"]]);
	await expect(groups.nth(0).getByRole("heading")).toContainText("This page");
	await expect(groups.nth(1).getByRole("heading")).toHaveText("Article/article.html?page=2");

	await chooseWorkspace(page, "Studio");
	await sendSheet(page).getByRole("button", { name: "Send 3 remarks" }).click();
	await expect(page.getByRole("link", { name: "Open the chat in Multica" })).toBeVisible();
	expect(extension.multica.requestsFor("createChat")).toHaveLength(1);
	expect(extension.multica.held.size).toBe(1);
	const [review] = extension.multica.held.values();
	expect(review?.content.match(/^## Page: .*$/gm)).toEqual([
		`## Page: <${LOCAL}>`,
		`## Page: <${SECOND}>`,
	]);
	expect(review?.content.match(/^### Remark \d+/gm)).toEqual([
		"### Remark 1",
		"### Remark 3",
		"### Remark 2",
	]);
	await expect(page.getByRole("button", { name: "Remarks 0" })).toBeVisible();
});
