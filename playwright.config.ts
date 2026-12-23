import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
	forbidOnly: true,
	projects: [{ name: "webkit", use: { ...devices["Desktop Safari"] } }],
	reporter: "list",
	testDir: "test/e2e",
	webServer: {
		command: "node test/pages/serve.mjs",
		url: "http://localhost:4319/article.html",
	},
});
