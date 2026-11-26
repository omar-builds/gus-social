// Prompt check without touching drafts: builds the real WF1 prompt for a sample KSU-student post and asks Gemini
// for Facebook + Instagram versions. Reads brand rules and platforms from the database; writes nothing.
// Usage: node --env-file=.env.local scripts/compare-prompt.mjs [label]
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";

const require = createRequire(import.meta.url);
const { buildPrompt, parseVariants, validateDraft } = require("../n8n/lib/generate.js");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const { data: brandRules } = await sb.from("brand_guideline").select("rule_type, rule_text");
const { data: platforms } = await sb.from("platform").select("name, char_limit, hashtag_min, hashtag_max");

const content = {
  content_category: "special", target_audience: "ksu_students", content_type: "image", menu_item: "2 Piece Dark plate",
  post_text: "Finals week is here. Come grab a 2 piece dark plate between study sessions, made fresh to order.",
};
const MODELS = ["gemini-flash-latest", "gemini-flash-lite-latest"];

async function ask(prompt) {
  for (const model of MODELS) {
    for (let i = 0; i < 2; i++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.8 } }),
        signal: AbortSignal.timeout(30000),
      }).catch((e) => ({ ok: false, status: e.name }));
      if (r.ok) return { model, json: await r.json() };
      console.log(`  ${model} -> ${r.status}, retrying`);
    }
  }
  return { model: "none", json: null };
}

console.log(`=== ${process.argv[2] ?? "run"} ===`);
for (const name of ["facebook", "instagram"]) {
  const rule = platforms.find((p) => p.name === name);
  const { model, json } = await ask(buildPrompt({ content, platform: name, rule, brandRules, campaign: null }));
  const variants = parseVariants(json);
  console.log(`\n[${name} · ${model}]`);
  for (const v of variants) {
    console.log(`  ${v.variant}: ${v.caption}\n     tags: ${(v.hashtags || []).join(" ")} | CTA: ${v.cta}`);
    const issues = validateDraft(name, v, rule, brandRules, []);
    if (issues.length) console.log(`     rule issues: ${issues.join("; ")}`);
  }
  if (!variants.length) console.log("  (no usable reply)");
}
