// Seed reference data + demo logins. Safe to re-run (skips what already exists).
// Usage: node --env-file=.env.local scripts/seed.mjs
// Demo passwords are written to demo-logins.local.md (git-ignored), never printed.
import fs from "node:fs";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } });
const must = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

// 1. Demo logins (one per role in BR-11)
const people = [
  { email: "manager@omarskitchen.example", full_name: "Kennesaw Store Manager", user_role: "store_manager" },
  { email: "corporate@omarskitchen.example", full_name: "Corporate Brand Reviewer", user_role: "corporate_reviewer" },
  { email: "admin@omarskitchen.example", full_name: "System Admin", user_role: "system_admin" },
];
const loginFile = "demo-logins.local.md";
const saved = fs.existsSync(loginFile) ? fs.readFileSync(loginFile, "utf8") : "";
const lines = ["# Demo logins (local only, do not commit)", "", "| Role | Email | Password |", "|---|---|---|"];
const authUsers = must(await sb.auth.admin.listUsers({ perPage: 200 }), "list users").users;
const ids = {};
for (const p of people) {
  let user = authUsers.find(u => u.email === p.email);
  let password = saved.match(new RegExp(`${p.email.replace(/\./g, "\\.")} \\| (\\S+) \\|`))?.[1];
  if (!user) {
    password = crypto.randomBytes(12).toString("base64url");
    user = must(await sb.auth.admin.createUser({ email: p.email, password, email_confirm: true }), `create ${p.email}`).user;
    console.log("created login:", p.email);
  } else console.log("login exists: ", p.email);
  lines.push(`| ${p.user_role} | ${p.email} | ${password ?? "(set before this file existed)"} |`);
  const existing = must(await sb.from("app_user").select("user_id").eq("auth_user_id", user.id), "find app_user");
  ids[p.user_role] = existing[0]?.user_id ?? must(await sb.from("app_user")
    .insert({ auth_user_id: user.id, email: p.email, full_name: p.full_name, user_role: p.user_role })
    .select("user_id").single(), `app_user ${p.email}`).user_id;
}
fs.writeFileSync(loginFile, lines.join("\n") + "\n", { mode: 0o600 });

// 2. Platforms and their content rules (FR-PC-01..05). Only the store's Facebook page publishes directly (BR-04).
must(await sb.from("platform").upsert([
  { name: "facebook", account_type: "store_owned", direct_publish: true, char_limit: 2000, hashtag_min: 0, hashtag_max: 2, credential_ref: "env:FB_PAGE_ACCESS_TOKEN" },
  { name: "instagram", account_type: "corporate", direct_publish: false, char_limit: 150, hashtag_min: 5, hashtag_max: 10 },
  { name: "tiktok", account_type: "corporate", direct_publish: false, char_limit: 300, hashtag_min: 3, hashtag_max: 5 },
  { name: "youtube", account_type: "corporate", direct_publish: false, char_limit: 100, hashtag_min: 0, hashtag_max: 3 },
], { onConflict: "name" }), "platforms");

// 3. Brand rules every prompt carries (BR-05, BR-07, BR-08)
const rules = [
  ["voice", "Warm, proud, Southern, family-friendly. Speak as \"we\" from the Kennesaw store. Short sentences."],
  ["voice", "Always name the Kennesaw store or its address (2825 S Main St NW) in the call to action."],
  ["banned_phrase", "Nashville hot"],
  ["banned_phrase", "Nashville-style"],
  ["voice", "Describe the chicken as Southern spicy fried chicken. Never state the brand rule itself in the caption."],
  ["hashtag", "Always include #GusKennesaw. Local tags: #KennesawEats #KSU #CobbCounty."],
  ["voice", "No unverified award, price, or hours claims. Do not invent menu items."],
  // Added 2026-11-25 from the brand research (school output/is3060-gus-brand-research-2026-11-25.md).
  ["voice", "Confident and heritage-proud, food first. Let the chicken be the hero: crispy outside, juicy inside, Southern spicy."],
  ["voice", "Never call the chicken mild or not spicy, and never call Gus's fast food or a chain. Say quality food, served fast."],
  ["voice", "Made to order means a short wait. Frame it as worth it; never apologize for it."],
  ["banned_phrase", "cheap eats"],
  ["banned_phrase", "#NashvilleHot"],
  ["banned_phrase", "#HotChicken"],
  ["hashtag", "Food tags that fit, within the platform's hashtag limit: #FriedChicken #SouthernFried #SpicyChicken #DowntownKennesaw #KSUEats. Mix them; don't repeat the same set every post."],
];
const haveRules = must(await sb.from("brand_guideline").select("rule_text"), "read rules").map(r => r.rule_text);
const newRules = rules.filter(([, t]) => !haveRules.includes(t))
  .map(([rule_type, rule_text]) => ({ rule_type, rule_text, updated_by: ids.system_admin }));
if (newRules.length) must(await sb.from("brand_guideline").insert(newRules), "rules");

// 4. One demo employee for the consent check (BR-06)
const emp = must(await sb.from("employee").select("employee_id").eq("full_name", "Marcus R."), "employee");
if (!emp.length) must(await sb.from("employee").insert({ full_name: "Marcus R." }), "employee insert");

const count = async t => (await sb.from(t).select("*", { count: "exact", head: true })).count;
console.log("rows:", { app_user: await count("app_user"), platform: await count("platform"),
  brand_guideline: await count("brand_guideline"), employee: await count("employee") });
console.log(`demo passwords saved to ${loginFile}`);
