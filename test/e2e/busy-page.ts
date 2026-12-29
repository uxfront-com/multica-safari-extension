import type { Page } from "@playwright/test";

const ORIGIN = "http://localhost:4319";
const BUSY = `${ORIGIN}/busy.html`;

/** Whether the page still has what its 20 remarks are about. "alike" words are in 2,500 other elements. */
export type Presence = "alike" | "found" | "gone";

/** 5,000 elements, and a text that changes 10 times a second. */
const BODY = `<!doctype html><title>Busy</title><body><p id="tick">0</p>${Array.from(
	{ length: 2500 },
	(_, index) => `<div><p id="p${index}">Words of row ${index}.</p></div>`,
).join("")}<script>
	const tick = document.getElementById("tick");
	let ticks = 0;
	setInterval(() => { tick.textContent = String(++ticks); }, 100);
</script>`;

const LOST_TEXT = { alike: "Words", gone: "Gone words" };

/** What the extension holds for the busy page: 5 remarks on text and 15 on elements, with the panel open. */
export function busyRemarks(presence: Presence) {
	const remarks = Array.from({ length: 20 }, (_, index) => {
		const row = `Words of row ${index * 40}.`;
		const remark = { address: BUSY, comment: "Look", id: `r${index}`, picture: "none" };
		if (index < 5) {
			const quote = presence === "found" ? row : "Gone words";
			return { ...remark, after: "", before: "", kind: "text", quote };
		}
		const subject =
			presence === "found"
				? { selector: `#p${index * 40}`, text: row }
				: { selector: "#gone", text: LOST_TEXT[presence] };
		return { ...remark, ...subject, kind: "element", role: "paragraph" };
	});
	return {
		[`settings:${ORIGIN}`]: { isFolded: false, side: "right", toolbar: "center" },
		[`site:${ORIGIN}`]: { remarks, send: { phase: "idle" }, titles: { [BUSY]: "Busy" } },
	};
}

export async function openBusyPage(page: Page): Promise<void> {
	await page.route(BUSY, (route) => route.fulfill({ body: BODY, contentType: "text/html" }));
	await page.goto(BUSY);
}
