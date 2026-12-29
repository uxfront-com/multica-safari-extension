import type { Page } from "@playwright/test";

/** A window of 6400 × 2666 pixels, the largest display the extension is measured on. */
export const WHOLE_WINDOW = { deviceScaleFactor: 2, viewport: { height: 1333, width: 3200 } };

/** A picture of a whole window full of text and color, as a `data:` address in each format Safari can give. */
export async function wholeWindow(page: Page): Promise<{ jpeg: string; png: string }> {
	const browser = page.context().browser();
	if (!browser) {
		throw new Error("No browser to draw the window in");
	}
	const drawn = await browser.newPage(WHOLE_WINDOW);
	const parts = Array.from(
		{ length: 900 },
		(_, index) =>
			`<p style="color:hsl(${index * 7} 60% 40%);background:linear-gradient(90deg,#fff,hsl(${index * 11} 60% 88%))">Paragraph ${index} with some words that vary ${Math.sin(index)} and go on for a while, as a page does.</p>`,
	);
	await drawn.setContent(`<body style="font:15px/1.5 sans-serif;columns:8">${parts.join("")}`);
	const png = await drawn.screenshot({ scale: "device" });
	const jpeg = await drawn.screenshot({ quality: 95, scale: "device", type: "jpeg" });
	await drawn.close();
	return {
		jpeg: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
		png: `data:image/png;base64,${png.toString("base64")}`,
	};
}
