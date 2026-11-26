// Starts n8n locally with the keys from .env.local.
// Usage: node --env-file=.env.local scripts/n8n.mjs   (or: npm run n8n)
// n8n 2.4x needs Node 24, so it runs on its own Node 24 via npx; the system Node 22 is untouched.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const N8N_VERSION = "2.47.7";
const NODE_VERSION = "24.22.3";

const child = spawn("npx", ["--yes", "-p", `node@${NODE_VERSION}`, "-p", `n8n@${N8N_VERSION}`, "n8n", "start"], {
  stdio: "inherit",
  cwd: root,
  env: {
    ...process.env,
    N8N_USER_FOLDER: path.join(root, ".n8n"),   // workflows + n8n's own data stay in the project (git-ignored)
    N8N_PORT: "5678",
    N8N_HOST: "localhost",
    N8N_SECURE_COOKIE: "false",                 // plain http on localhost
    GENERIC_TIMEZONE: "America/New_York",       // store time for scheduling
    N8N_DIAGNOSTICS_ENABLED: "false",
    N8N_BLOCK_ENV_ACCESS_IN_NODE: "false",      // lets HTTP nodes read keys via {{ $env.NAME }}
    N8N_PERSONALIZATION_ENABLED: "false",
  },
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
