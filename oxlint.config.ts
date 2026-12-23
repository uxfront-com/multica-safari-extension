import base from "@uxfront/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
	extends: [base],
	// oxlint reads these two only from the root config, so they're restated here.
	env: base.env,
	ignorePatterns: [...base.ignorePatterns, "app/**", "build/**", "native/**"],
	options: { typeAware: true },
});
