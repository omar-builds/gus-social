// Dev helper: run SQL queries and print the rows. Usage: node scripts/q.mjs "select ..." ["select ..."]
import { connect } from "./db.mjs";
const c = await connect();
for (const q of process.argv.slice(2)) console.table((await c.query(q)).rows);
await c.end();
