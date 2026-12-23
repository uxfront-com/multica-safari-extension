/**
 * The address a page's remarks are kept under, or `undefined` for a page that can't be reviewed.
 * It drops the fragment, unless it's one that an app uses as a route, like `#/settings`, and any user name
 * and password, since the address reaches the agent.
 */
export function pageAddress(url: string | undefined): string | undefined {
	if (url === undefined || !URL.canParse(url)) {
		return undefined;
	}
	const page = new URL(url);
	if (page.protocol !== "https:" && page.protocol !== "http:") {
		return undefined;
	}
	if (!page.hash.startsWith("#/")) {
		page.hash = "";
	}
	page.username = "";
	page.password = "";
	return page.href;
}

/** The site an address belongs to. `http://localhost:3000` and `http://localhost:4000` are two. */
export function siteOf(address: string): string {
	return new URL(address).origin;
}
