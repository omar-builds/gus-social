// Step 0.4 done-check: prove row-level security enforces the approval rules (BR-01..03, BR-11).
// Usage: node --env-file=.env.local scripts/test-rls.mjs   (creates a throwaway post, then deletes it)
import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY, opts);
const logins = fs.readFileSync("demo-logins.local.md", "utf8");
const pw = email => logins.match(new RegExp(`${email.replace(/\./g, "\\.")} \\| (\\S+) \\|`))[1];

async function signIn(email) {
  const c = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: pw(email) });
  if (error) throw new Error(`sign-in ${email}: ${error.message}`);
  return c;
}
const ids = Object.fromEntries((await admin.from("app_user").select("user_id,user_role")).data.map(u => [u.user_role, u.user_id]));
const manager = await signIn("manager@omarskitchen.example");
const corporate = await signIn("corporate@omarskitchen.example");
const anon = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, opts);

// Throwaway fixture written with the service key (like n8n would)
const fb = (await admin.from("platform").select("platform_id").eq("name", "facebook").single()).data.platform_id;
const content = (await admin.from("content").insert({ submitted_by: ids.store_manager, content_category: "special",
  content_type: "text", post_text: "RLS test post", target_audience: "families", status: "in_review" }).select().single()).data;
const post = (await admin.from("generated_post").insert({ content_id: content.content_id, platform_id: fb,
  caption_text: "RLS test caption", cta_text: "Visit us in Kennesaw", ai_service: "test" }).select().single()).data;

const approval = (tier, approver) => ({ post_id: post.post_id, approver_id: approver, approval_tier: tier, approval_action: "approve" });
const tests = [
  ["Signed-out visitor cannot read content", false, () => anon.from("content").select("content_id").limit(1)],
  ["Corporate CANNOT record a store-tier approval", false, () => corporate.from("approval_record").insert(approval("store", ids.corporate_reviewer))],
  ["Manager CANNOT record a corporate-tier approval", false, () => manager.from("approval_record").insert(approval("corporate", ids.store_manager))],
  ["Manager CANNOT approve while posing as corporate", false, () => manager.from("approval_record").insert(approval("store", ids.corporate_reviewer))],
  ["Manager CANNOT change a post's status directly", false, () => manager.from("generated_post").update({ approval_status: "approved" }).eq("post_id", post.post_id).select()],
  ["Manager CANNOT clear the brand-assets flag", false, () => manager.from("generated_post").update({ uses_brand_assets: false }).eq("post_id", post.post_id).select()],
  ["Manager CAN record a store-tier approval", true, () => manager.from("approval_record").insert(approval("store", ids.store_manager))],
  ["Corporate CAN record a corporate-tier approval", true, () => corporate.from("approval_record").insert(approval("corporate", ids.corporate_reviewer))],
  ["Manager CAN edit the caption text", true, () => manager.from("generated_post").update({ caption_text: "Edited by manager" }).eq("post_id", post.post_id).select()],
];

let failed = 0;
for (const [name, shouldWork, run] of tests) {
  const { data, error } = await run();
  // A blocked UPDATE/SELECT can come back as an error OR as zero rows; both count as blocked.
  const worked = !error && !(Array.isArray(data) && data.length === 0);
  const pass = worked === shouldWork;
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${error && !shouldWork ? `  (${error.code})` : ""}`);
}
await admin.from("content").delete().eq("content_id", content.content_id); // cascades to post + approvals
console.log(failed ? `\n${failed} test(s) failed` : "\nAll RLS checks passed. Test post deleted.");
process.exit(failed ? 1 : 0);
