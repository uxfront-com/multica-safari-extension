import { element } from "./dom.js";
import { icon } from "./icons.js";

export const quiet = (text: string) => element("p", { className: "quiet" }, text);

/** Something that went wrong. Its mark says so without the color. */
export const alert = (text: string) =>
	element("p", { className: "problem" }, icon("alert"), element("span", {}, text));
