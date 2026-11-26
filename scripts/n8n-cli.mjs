// Runs an n8n CLI command against this project's local n8n data (same Node 24 + version as scripts/n8n.mjs).
// Usage: node --env-file=.env.local scripts/n8n-cli.mjs import:workflow --input=n8n/workflows/wf1-generate.json
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const r = spawnSync("npx", ["--yes", "-p", "node@24.22.3", "-p", "n8n@2.47.7", "n8n", ...process.argv.slice(2)], {
  stdio: "inherit", cwd: root,
  env: { ...process.env, N8N_USER_FOLDER: path.join(root, ".n8n"), N8N_DIAGNOSTICS_ENABLED: "false", N8N_BLOCK_ENV_ACCESS_IN_NODE: "false" },
});
process.exit(r.status ?? 1);
