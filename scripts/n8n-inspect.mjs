// Prints what each node in the latest n8n execution produced (or its error). Debugging aid.
// Usage: node scripts/n8n-inspect.mjs [executionId]
import { execFileSync } from "node:child_process";
import { parse } from "flatted";
const db = ".n8n/.n8n/database.sqlite";
const q = (sql) => execFileSync("sqlite3", [db, sql], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
const id = process.argv[2] || q("select id from execution_entity order by id desc limit 1");
console.log("execution", id, q(`select status from execution_entity where id=${id}`));
const data = parse(q(`select data from execution_data where executionId=${id}`));
for (const [name, runs] of Object.entries(data.resultData.runData)) {
  for (const run of runs) {
    if (run.error) { console.log(`\n✗ ${name}: ${run.error.message} ${run.error.description ?? ""}`.slice(0, 600)); continue; }
    const outs = run.data?.main ?? [];
    outs.forEach((items, o) => {
      if (!items?.length) return;
      console.log(`\n✓ ${name}${outs.length > 1 ? ` [output ${o}]` : ""}: ${items.length} item(s)`);
      for (const it of items.slice(0, 4)) console.log("   " + JSON.stringify(it.json).slice(0, 400));
    });
  }
}
