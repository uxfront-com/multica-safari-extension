const STYLES = `
:host {
	all: initial !important;
	position: fixed !important;
	inset: auto 0 16px !important;
	z-index: 2147483647 !important;
	display: flex !important;
	justify-content: center !important;
	pointer-events: none !important;
	color-scheme: light dark !important;
}
[role="toolbar"] {
	padding: 8px 16px;
	border: 1px solid light-dark(#0003, #fff4);
	border-radius: 999px;
	background: light-dark(#fff, #222);
	color: light-dark(#111, #eee);
	font: 13px/1.5 system-ui;
	pointer-events: auto;
}
`;

/** Adds the toolbar to the page, and returns a function that removes it. */
export function showToolbar(): () => void {
	const host = document.createElement("multica-review");
	const root = host.attachShadow({ mode: "closed" });
	// A constructed style sheet, since a page's content security policy can block a style element.
	const styles = new CSSStyleSheet();
	styles.replaceSync(STYLES);
	root.adoptedStyleSheets = [styles];

	const toolbar = document.createElement("div");
	toolbar.role = "toolbar";
	toolbar.ariaLabel = "Multica Review";
	toolbar.textContent = "Review mode is on";
	root.append(toolbar);

	document.documentElement.append(host);
	return () => host.remove();
}
