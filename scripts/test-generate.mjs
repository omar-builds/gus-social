// Step 1.2 check: trigger the n8n Generate workflow for one submission and print the drafts it saved.
// Usage: node --env-file=.env.local scripts/test-generate.mjs <content_id>
import { createClient } from "@supabase/supabase-js";

const contentId = Number(process.argv[2]);
if (!contentId) throw new Error("pass a content_id");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const started = Date.now();
const r = await fetch("http://localhost:5678/webhook/generate", {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-webhook-secret": process.env.N8N_WEBHOOK_SECRET },
  body: JSON.stringify({ content_id: contentId }),
});
console.log("webhook ->", r.status, await r.text());

let content;
for (let i = 0; i < 45; i++) {
  await new Promise((res) => setTimeout(res, 4000));
  ({ data: content } = await sb.from("content").select("status, generation_note").eq("content_id", contentId).single());
  if (!["generating", "submitted"].includes(content.status)) break;
}
console.log(`content after ${Math.round((Date.now() - started) / 1000)} s:`, content);

const { data: posts } = await sb.from("generated_post")
  .select("variant, version_no, ai_service, caption_text, hook_text, hashtags, yt_title, cta_text, uses_brand_assets, rule_issues, created_at, platform:platform_id(name)")
  .eq("content_id", contentId).gte("created_at", new Date(started - 5000).toISOString()).order("platform_id").order("variant");
for (const p of posts ?? [])
  console.log(`\n[${p.platform.name} ${p.variant} v${p.version_no} · ${p.ai_service}] brand-assets=${p.uses_brand_assets} issues=${JSON.stringify(p.rule_issues)}` +
    (p.hook_text ? `\n  hook: ${p.hook_text}` : "") + `\n  ${p.caption_text}` + (p.hashtags ? `\n  ${p.hashtags}` : "") + `\n  CTA: ${p.cta_text}`);
console.log(`\n${posts?.length ?? 0} draft rows saved this run`);
