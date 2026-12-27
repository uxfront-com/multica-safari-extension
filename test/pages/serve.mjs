// Serves this folder at http://localhost:4319, for the end-to-end tests and the Safari checklist.
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const PORT = 4319;
const PAGES = new Set(["article.html", "hostile.html", "parts.html"]);

async function respond(request, response) {
	const page = new URL(request.url ?? "/", "http://localhost").pathname.slice(1);
	if (!PAGES.has(page)) {
		response.writeHead(404).end("Not found");
		return;
	}
	const html = await readFile(new URL(page, import.meta.url));
	response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(html);
}

createServer((request, response) => {
	void respond(request, response);
}).listen(PORT, "localhost", () => {
	process.stdout.write(`Open http://localhost:${PORT}/hostile.html\n`);
});
