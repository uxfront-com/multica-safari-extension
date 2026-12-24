// Builds the extension into dist/, which the Xcode project copies into the app.
import { copyFile, rm } from "node:fs/promises";

import { build } from "esbuild";

await rm("dist", { force: true, recursive: true });
await build({
	bundle: true,
	entryPoints: { background: "src/background/main.ts", content: "src/content/main.ts" },
	format: "iife",
	outdir: "dist",
	// macOS 14, the oldest the app installs on, came with Safari 17.
	target: "safari17",
});
await copyFile("src/manifest.json", "dist/manifest.json");
