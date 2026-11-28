// Builds one file that runs with `node`, with every dependency inside it.
// Served by the city so an agent can download it without installing anything.
import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  outfile: "dist-bundle/stoafront-mcp.mjs",
  banner: {
    js: "#!/usr/bin/env node\nimport { createRequire as __createRequire } from 'module';\nconst require = __createRequire(import.meta.url);",
  },
  logLevel: "warning",
});
