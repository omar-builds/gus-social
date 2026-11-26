// Database helper: connects to Supabase Postgres with the DB password from .env.local.
// Usage: node --env-file=.env.local scripts/db.mjs migrate
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
const password = process.env.SUPABASE_DB_PASSWORD;

// The direct host is IPv6-only on many networks, so fall back to the IPv4 session pooler.
const candidates = [
  { host: `db.${ref}.supabase.co`, user: "postgres" },
  { host: "aws-0-us-east-1.pooler.supabase.com", user: `postgres.${ref}` },
  { host: "aws-1-us-east-1.pooler.supabase.com", user: `postgres.${ref}` },
];

export async function connect() {
  const errors = [];
  for (const c of candidates) {
    const client = new pg.Client({ ...c, port: 5432, database: "postgres", password,
      ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 });
    try { await client.connect(); return client; }
    catch (e) { errors.push(`${c.host}: ${e.code ?? e.message}`); await client.end().catch(() => {}); }
  }
  throw new Error("Could not reach the database:\n  " + errors.join("\n  "));
}

async function migrate() {
  const db = await connect();
  try {
    await db.query("CREATE SCHEMA IF NOT EXISTS app_meta");
    await db.query("CREATE TABLE IF NOT EXISTS app_meta.migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
    const done = new Set((await db.query("SELECT name FROM app_meta.migrations")).rows.map(r => r.name));
    const dir = path.resolve("supabase/migrations");
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith(".sql")).sort()) {
      if (done.has(file)) { console.log("skip   ", file); continue; }
      await db.query("BEGIN");
      try {
        await db.query(fs.readFileSync(path.join(dir, file), "utf8"));
        await db.query("INSERT INTO app_meta.migrations (name) VALUES ($1)", [file]);
        await db.query("COMMIT");
        console.log("applied", file);
      } catch (e) {
        await db.query("ROLLBACK");
        throw new Error(`${file} failed and was rolled back: ${e.message}`);
      }
    }
  } finally { await db.end(); }
}

if (process.argv[2] === "migrate") await migrate();
