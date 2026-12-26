const SVG = "http://www.w3.org/2000/svg";

/** Each drawing as one line, on a square of 24 by 24. */
const DRAWINGS = {
	alert: "M12 4 21 20H3zM12 10v4.5M12 17.4v.1",
	change:
		"M4 8h8M16 8h4M12 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 16h4M12 16h8M8 16a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
	check: "m5 12.5 4.5 4.5L19 7",
	collapse: "m9 5 7 7-7 7",
	comment: "M5 5h14v11h-7l-4 4v-4H5z",
	delete: "M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.5 11v5M13.5 11v5",
	edit: "m5 19 1-4L16 5l3 3L9 18zM14 7l3 3",
	gone: "M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0M6.5 6.5l11 11",
	grip: "M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1",
	lock: "M6 11h12v8.5H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
	remarks: "M9 6h11M9 12h11M9 18h11M4.5 6v.1M4.5 12v.1M4.5 18v.1",
	send: "M20 4 3.5 10.5l7 3 3 7zM20 4l-9.5 9.5",
	switchSides: "m7 8-4 4 4 4M17 8l4 4-4 4M3 12h18",
	turnOff: "M12 4v8M7.8 6.5a7 7 0 1 0 8.4 0",
} as const;

export type IconName = keyof typeof DRAWINGS;

/** A drawing that repeats what words say beside it, or what its button is named. */
export function icon(name: IconName): SVGSVGElement {
	const drawing = document.createElementNS(SVG, "svg");
	drawing.setAttribute("viewBox", "0 0 24 24");
	drawing.setAttribute("aria-hidden", "true");
	drawing.classList.add("icon", `icon-${name}`);
	const line = document.createElementNS(SVG, "path");
	line.setAttribute("d", DRAWINGS[name]);
	drawing.append(line);
	return drawing;
}
