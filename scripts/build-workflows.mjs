// Builds n8n workflow JSON from readable source, pasting n8n/lib/generate.js into each Code node.
// Usage: node scripts/build-workflows.mjs   -> n8n/workflows/wf1-generate.json
// Keys are never written into the JSON; nodes read them at run time with {{ $env.NAME }}.
import fs from "node:fs";
import crypto from "node:crypto";

const lib = fs.readFileSync("n8n/lib/generate.js", "utf8").replace(/if \(typeof module[\s\S]*$/, "");
const SB = "={{ $env.NEXT_PUBLIC_SUPABASE_URL }}/rest/v1";
const sbHeaders = [
  { name: "apikey", value: "={{ $env.SUPABASE_SERVICE_ROLE_KEY }}" },
  { name: "Authorization", value: "=Bearer {{ $env.SUPABASE_SERVICE_ROLE_KEY }}" },
];
const id = () => crypto.randomUUID();
let x = 0;
const pos = (col, row = 0) => [col * 260, row * 200];

function node(name, type, typeVersion, parameters, position, extra = {}) {
  return { id: id(), name, type, typeVersion, position, parameters, ...extra };
}
function http(name, position, { method = "GET", url, headers = [], body, extra = {} }) {
  return node(name, "n8n-nodes-base.httpRequest", 4.2, {
    method, url,
    sendHeaders: true, headerParameters: { parameters: [...sbHeaders, ...headers] },
    ...(body ? { sendBody: true, specifyBody: "json", jsonBody: body } : {}),
    options: {},
  }, position, extra);
}
function gemini(name, position, model, extra) {
  return node(name, "n8n-nodes-base.httpRequest", 4.2, {
    method: "POST",
    url: `=https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    sendHeaders: true,
    headerParameters: { parameters: [{ name: "x-goog-api-key", value: "={{ $env.GEMINI_API_KEY }}" }] },
    sendBody: true, specifyBody: "json", jsonBody: "={{ JSON.stringify($json.body) }}",
    options: { timeout: 25000 },
  }, position, { retryOnFail: true, maxTries: 2, waitBetweenTries: 2000, onError: "continueErrorOutput", notesInFlow: true, ...extra });
}
const code = (name, position, body, notes) =>
  node(name, "n8n-nodes-base.code", 2, { mode: "runOnceForAllItems", jsCode: `${lib}\n// ---- ${name} ----\n${body.trim()}\n` }, position, { notes, notesInFlow: true });

// ---------- Code node bodies ----------
const PLAN = `
const content = $('Get submission').first().json;
const platforms = $('Get platform rules').all().map((i) => i.json);
const brandRules = $('Get brand rules').all().map((i) => i.json);
// Regenerate (spec 6.1): redo one platform with the manager's feedback as the next version round.
const regen = $('Content Submitted').first().json.body.regenerate || null;
const existing = $('Get existing drafts').all().map((i) => i.json).filter((r) => r.platform_id);
let plan = planPlatforms(content, platforms);
if (regen) plan = plan.filter((p) => p.name === regen.platform);
const skips = regen ? [] : plan.filter((p) => p.skip).map((p) => p.skip);
const todo = plan.filter((p) => !p.skip);
if (!todo.length) return [{ json: { platform: null, skips } }];
return todo.map((p) => ({ json: {
  platform: p.name, platform_id: p.rule.platform_id, rule: p.rule, skips,
  version_no: 1 + Math.max(0, ...existing.filter((r) => r.platform_id === p.rule.platform_id).map((r) => r.version_no)),
  feedback: regen ? regen.feedback : null,
  body: {
    contents: [{ parts: [{ text: buildPrompt({ content, platform: p.name, rule: p.rule, brandRules, campaign: content.campaign, feedback: regen ? regen.feedback : null }) }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.9 },
  },
} }));`;

// Runs for each branch that produced drafts: primary model, fallback model, or saved demo copy.
const validateBody = (source) => `
const content = $('Get submission').first().json;
const brandRules = $('Get brand rules').all().map((i) => i.json);
const media = (content.content_media || [])[0];
const out = [];
for (let i = 0; i < $input.all().length; i++) {
  const plan = $('Plan platforms & build prompts').itemMatching(i).json;
  const res = $input.all()[i].json;
  ${source === "demo"
    ? "const variants = savedDemoCopy(plan.platform, content); const model = 'saved-demo-copy';"
    : `const variants = parseVariants(res); const model = '${source}';`}
  if (variants.length < 2) continue; // unusable reply; this platform is reported as missing below
  out.push({ json: { ...plan, model, variants, media_path: media ? media.file_path : null } });
}
return out;`;

const CHECK = `
const brandRules = $('Get brand rules').all().map((i) => i.json);
const items = $input.all().map((i) => i.json);
return items.map((it) => {
  const others = items.filter((o) => o.platform !== it.platform).flatMap((o) => o.variants.map((v) => v.caption));
  const issues = it.variants.map((v) => validateDraft(it.platform, v, it.rule, brandRules, others));
  return { json: { ...it, issues, needsRevision: issues.some((list) => list.length > 0) && it.model !== 'saved-demo-copy' } };
});`;

const REVISE = `
const content = $('Get submission').first().json;
const brandRules = $('Get brand rules').all().map((i) => i.json);
return $input.all().map(({ json: it }) => {
  const failed = [...new Set(it.issues.flat())];
  return { json: { ...it, failed, body: {
    contents: [{ parts: [{ text: buildPrompt({ content, platform: it.platform, rule: it.rule, brandRules, campaign: content.campaign, feedback: it.feedback, failedRules: failed }) }] }],
    generationConfig: { responseMimeType: "application/json", temperature: 0.7 },
  } } };
});`;

const RECHECK = `
const brandRules = $('Get brand rules').all().map((i) => i.json);
return $input.all().map((item, i) => {
  const before = $('Build revision prompt').itemMatching(i).json;
  const revised = item.json.candidates ? parseVariants(item.json) : [];
  if (revised.length < 2) return { json: before }; // revision failed: keep the first draft with its issues
  const issues = revised.map((v) => validateDraft(before.platform, v, before.rule, brandRules, []));
  return { json: { ...before, variants: revised, issues, auto_revised: true, model: 'gemini-flash-lite-latest' } }; // audit trail: model that wrote the fix
});`;

const ROWS = `
const content = $('Get submission').first().json;
return $input.all().map(({ json: it }) => ({ json: { rows: it.variants.map((v, k) => ({
  content_id: content.content_id, platform_id: it.platform_id, variant: v.variant, version_no: it.version_no,
  regen_count: it.version_no - 1, auto_revised: !!it.auto_revised,
  caption_text: v.caption.slice(0, 2200), hook_text: v.hook ? v.hook.slice(0, 100) : null,
  hashtags: (v.hashtags || []).map((t) => (t.startsWith('#') ? t : '#' + t.replace(/\\s+/g, ''))).join(' ') || null,
  yt_title: v.yt_title ? v.yt_title.slice(0, 100) : null, yt_description: v.yt_description || null,
  cta_text: (v.cta || 'Visit us in Kennesaw').slice(0, 150), media_path: it.media_path, ai_service: it.model,
  uses_brand_assets: /gus/i.test([v.caption, v.hook, v.yt_title, v.cta, ...(v.hashtags || [])].join(' ')),
  approval_status: 'pending_store', rule_issues: (it.issues && it.issues[k]) || [],
})) } }));`;

const FINISH = `
const content = $('Get submission').first().json;
const plan = $('Plan platforms & build prompts').all().map((i) => i.json);
const saved = $('Saved drafts').all().length ? $('Prepare rows').all().map((i) => i.json.rows[0]) : [];
const skips = plan[0] ? plan[0].skips || [] : [];
const missing = plan.filter((p) => p.platform).length - $('Prepare rows').all().length;
const demo = saved.some((r) => r.ai_service === 'saved-demo-copy');
const notes = [...skips];
if (missing > 0) notes.push(missing + ' platform(s) got no usable AI reply. Try Regenerate.');
if (demo) notes.push('AI service was unavailable, so saved demo copy was used (labeled on each post).');
return [{ json: { content_id: content.content_id, note: notes.join(' ') || null } }];`;

// ---------- Workflow ----------
const nodes = [
  node("Content Submitted", "n8n-nodes-base.webhook", 2, { httpMethod: "POST", path: "generate", responseMode: "responseNode", options: {} }, pos(0, 1), { webhookId: id() }),
  node("Secret OK?", "n8n-nodes-base.if", 2, {
    conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose" }, combinator: "and",
      conditions: [{ id: id(), leftValue: "={{ $json.headers['x-webhook-secret'] }}", rightValue: "={{ $env.N8N_WEBHOOK_SECRET }}", operator: { type: "string", operation: "equals" } }] },
    options: {},
  }, pos(1, 1), { notes: "Only the dashboard knows the shared secret", notesInFlow: true }),
  node("Reject", "n8n-nodes-base.respondToWebhook", 1.1, { respondWith: "json", responseBody: '={ "error": "unauthorized" }', options: { responseCode: 401 } }, pos(2, 2)),
  node("Accepted", "n8n-nodes-base.respondToWebhook", 1.1, { respondWith: "json", responseBody: '={ "ok": true }', options: { responseCode: 202 } }, pos(2, 1)),
  http("Get submission", pos(3, 1), { url: `${SB}/content?content_id=eq.{{ $('Content Submitted').first().json.body.content_id }}&select=*,content_media(file_path,media_type),campaign(name,offer_terms,start_date,end_date)` }),
  http("Mark generating", pos(4, 1), { method: "PATCH", url: `${SB}/content?content_id=eq.{{ $json.content_id }}`, body: '={ "status": "generating", "generation_note": null }' }),
  http("Get platform rules", pos(5, 1), { url: `${SB}/platform?select=*`, extra: { executeOnce: true } }),
  http("Get brand rules", pos(6, 1), { url: `${SB}/brand_guideline?select=rule_type,rule_text`, extra: { executeOnce: true } }),
  http("Get existing drafts", pos(6, 0), { url: `${SB}/generated_post?content_id=eq.{{ $('Get submission').first().json.content_id }}&select=platform_id,version_no`,
    extra: { executeOnce: true, alwaysOutputData: true, notes: "For Regenerate: next version number" } }),
  code("Plan platforms & build prompts", pos(7, 1), PLAN, "Spec 6.3: one prompt per platform; TikTok/YouTube skipped without video"),
  node("Any platforms?", "n8n-nodes-base.if", 2, {
    conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose" }, combinator: "and",
      conditions: [{ id: id(), leftValue: "={{ $json.platform }}", rightValue: "", operator: { type: "string", operation: "exists", singleValue: true } }] },
    options: {},
  }, pos(8, 1)),
  gemini("Gemini (flash-latest)", pos(9, 1), "gemini-flash-latest", { notes: "Primary model: 2 tries, then falls back" }),
  gemini("Gemini (fallback: flash-lite)", pos(10, 2), "gemini-flash-lite-latest", { notes: "Used only if the primary is busy" }),
  code("Saved demo copy", pos(11, 3), validateBody("demo"), "Last resort for a live demo; labeled saved-demo-copy"),
  code("Read drafts (primary)", pos(10, 0), validateBody("gemini-flash-latest")),
  code("Read drafts (fallback)", pos(11, 2), validateBody("gemini-flash-lite-latest")),
  code("Check platform rules", pos(12, 1), CHECK, "Spec 6.4: limits, hashtags, banned phrases, local CTA, duplicates"),
  node("Needs revision?", "n8n-nodes-base.if", 2, {
    conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose" }, combinator: "and",
      conditions: [{ id: id(), leftValue: "={{ $json.needsRevision }}", rightValue: "", operator: { type: "boolean", operation: "true", singleValue: true } }] },
    options: {},
  }, pos(13, 1)),
  code("Build revision prompt", pos(14, 2), REVISE, "Tells the AI exactly which rules it broke"),
  gemini("Gemini (revision)", pos(15, 2), "gemini-flash-lite-latest", { onError: "continueRegularOutput", maxTries: 3, notes: "Uses the lighter model, which is rarely busy" }),
  code("Re-check revision", pos(16, 2), RECHECK, "Still failing? Kept, with issues shown to the manager"),
  code("Prepare rows", pos(17, 1), ROWS),
  http("Saved drafts", pos(18, 1), { method: "POST", url: `${SB}/generated_post`, body: "={{ JSON.stringify($json.rows) }}",
    headers: [{ name: "Prefer", value: "return=minimal" }] }),
  code("Summarize", pos(19, 1), FINISH),
  http("Mark in review", pos(20, 1), { method: "PATCH", url: `${SB}/content?content_id=eq.{{ $json.content_id }}`,
    body: '={{ JSON.stringify({ status: "in_review", generation_note: $json.note }) }}' }),
  http("Mark failed", pos(9, 3), { method: "PATCH", url: `${SB}/content?content_id=eq.{{ $('Get submission').first().json.content_id }}`,
    body: `={{ JSON.stringify({ status: "draft", generation_note: ($json.skips || []).concat(["No platform could be generated."]).join(" ") }) }}` }),
];
for (const n of nodes) if (n.name === "Summarize" || n.name === "Mark in review") n.executeOnce = true;

const link = (to, index = 0) => ({ node: to, type: "main", index });
const connections = {
  "Content Submitted": { main: [[link("Secret OK?")]] },
  "Secret OK?": { main: [[link("Accepted")], [link("Reject")]] },
  Accepted: { main: [[link("Get submission")]] },
  "Get submission": { main: [[link("Mark generating")]] },
  "Mark generating": { main: [[link("Get platform rules")]] },
  "Get platform rules": { main: [[link("Get brand rules")]] },
  "Get brand rules": { main: [[link("Get existing drafts")]] },
  "Get existing drafts": { main: [[link("Plan platforms & build prompts")]] },
  "Plan platforms & build prompts": { main: [[link("Any platforms?")]] },
  "Any platforms?": { main: [[link("Gemini (flash-latest)")], [link("Mark failed")]] },
  "Gemini (flash-latest)": { main: [[link("Read drafts (primary)")], [link("Gemini (fallback: flash-lite)")]] },
  "Gemini (fallback: flash-lite)": { main: [[link("Read drafts (fallback)")], [link("Saved demo copy")]] },
  "Read drafts (primary)": { main: [[link("Check platform rules")]] },
  "Read drafts (fallback)": { main: [[link("Check platform rules")]] },
  "Saved demo copy": { main: [[link("Check platform rules")]] },
  "Check platform rules": { main: [[link("Needs revision?")]] },
  "Needs revision?": { main: [[link("Build revision prompt")], [link("Prepare rows")]] },
  "Build revision prompt": { main: [[link("Gemini (revision)")]] },
  "Gemini (revision)": { main: [[link("Re-check revision")]] },
  "Re-check revision": { main: [[link("Prepare rows")]] },
  "Prepare rows": { main: [[link("Saved drafts")]] },
  "Saved drafts": { main: [[link("Summarize")]] },
  Summarize: { main: [[link("Mark in review")]] },
};

const workflow = {
  id: "wf1GenerateGus01", name: "WF1 Generate posts", active: true, nodes, connections,
  settings: { executionOrder: "v1", saveManualExecutions: true, saveDataSuccessExecution: "all", saveDataErrorExecution: "all" },
  pinData: {}, meta: { templateCredsSetupCompleted: true }, tags: [],
};
fs.mkdirSync("n8n/workflows", { recursive: true });
fs.writeFileSync("n8n/workflows/wf1-generate.json", JSON.stringify(workflow, null, 2));
console.log(`wf1-generate.json: ${nodes.length} nodes`);

// ======================= WF2 Route approval decision =======================
// Called by the dashboard right after a person records an Approve / Edit / Regenerate / Reject.
// Reads the decision back from the database (never trusts the caller), applies specs 6.1/6.2/3.4,
// moves the post's status with the service key, and asks WF1 for a new version on Regenerate.
const decideLib = fs.readFileSync("n8n/lib/decide.js", "utf8").replace(/if \(typeof module[\s\S]*$/, "");
const code2 = (name, position, body, notes) =>
  node(name, "n8n-nodes-base.code", 2, { mode: "runOnceForAllItems", jsCode: `${decideLib}\n// ---- ${name} ----\n${body.trim()}\n` }, position, { notes, notesInFlow: true });
const POST_ID = "{{ $('Decision Recorded').first().json.body.post_id }}";

const DECIDE = `
const post = $('Get post').first().json;
const decision = $('Get latest decision').first().json;
const consents = (post.content && post.content.consent_record) || [];
if (!decision || !decision.approval_tier) return [{ json: { blocked: true, result: 'No decision recorded for this post.' } }];
const r = decide({ post, decision, consents });
return [{ json: { ...r, post_id: post.post_id, content_id: post.content_id, platform_id: post.platform_id, version_no: post.version_no } }];`;

const wf2nodes = [
  node("Decision Recorded", "n8n-nodes-base.webhook", 2, { httpMethod: "POST", path: "route-approval", responseMode: "responseNode", options: {} }, pos(0, 1), { webhookId: id() }),
  node("Secret OK?", "n8n-nodes-base.if", 2, {
    conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose" }, combinator: "and",
      conditions: [{ id: id(), leftValue: "={{ $json.headers['x-webhook-secret'] }}", rightValue: "={{ $env.N8N_WEBHOOK_SECRET }}", operator: { type: "string", operation: "equals" } }] },
    options: {},
  }, pos(1, 1)),
  node("Reject", "n8n-nodes-base.respondToWebhook", 1.1, { respondWith: "json", responseBody: '={ "error": "unauthorized" }', options: { responseCode: 401 } }, pos(2, 2)),
  http("Get post", pos(2, 1), { url: `${SB}/generated_post?post_id=eq.${POST_ID}&select=*,platform:platform_id(name,account_type),content:content_id(content_id,consent_record(consent_state))` }),
  http("Get latest decision", pos(3, 1), { url: `${SB}/approval_record?post_id=eq.${POST_ID}&order=decided_at.desc,approval_id.desc&limit=1`, extra: { alwaysOutputData: true } }),
  code2("Apply decision rules", pos(4, 1), DECIDE, "Specs 6.1 + 6.2 + 3.4: approve, edit, regenerate, reject"),
  node("Allowed?", "n8n-nodes-base.if", 2, {
    conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose" }, combinator: "and",
      conditions: [{ id: id(), leftValue: "={{ $json.blocked }}", rightValue: "", operator: { type: "boolean", operation: "false", singleValue: true } }] },
    options: {},
  }, pos(5, 1)),
  http("Update chosen version", pos(6, 1), { method: "PATCH", url: `${SB}/generated_post?post_id=eq.{{ $json.post_id }}`,
    body: "={{ JSON.stringify({ approval_status: $json.chosen }) }}" }),
  http("Close other version", pos(7, 1), { method: "PATCH",
    url: `${SB}/generated_post?content_id=eq.{{ $('Apply decision rules').first().json.content_id }}&platform_id=eq.{{ $('Apply decision rules').first().json.platform_id }}&version_no=eq.{{ $('Apply decision rules').first().json.version_no }}&post_id=neq.{{ $('Apply decision rules').first().json.post_id }}&approval_status=eq.pending_store`,
    body: "={{ JSON.stringify({ approval_status: $('Apply decision rules').first().json.others }) }}", extra: { notes: "The version not picked (A or B) is closed" } }),
  node("Regenerate?", "n8n-nodes-base.if", 2, {
    conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose" }, combinator: "and",
      conditions: [{ id: id(), leftValue: "={{ $('Apply decision rules').first().json.regenerate }}", rightValue: "", operator: { type: "object", operation: "exists", singleValue: true } }] },
    options: {},
  }, pos(8, 1)),
  node("Ask WF1 for a new version", "n8n-nodes-base.httpRequest", 4.2, {
    method: "POST", url: "=http://localhost:{{ $env.N8N_PORT || 5678 }}/webhook/generate",
    sendHeaders: true, headerParameters: { parameters: [{ name: "x-webhook-secret", value: "={{ $env.N8N_WEBHOOK_SECRET }}" }] },
    sendBody: true, specifyBody: "json",
    jsonBody: "={{ JSON.stringify({ content_id: $('Apply decision rules').first().json.content_id, regenerate: $('Apply decision rules').first().json.regenerate }) }}",
    options: {},
  }, pos(9, 0)),
  node("Respond", "n8n-nodes-base.respondToWebhook", 1.1, { respondWith: "json",
    responseBody: "={{ JSON.stringify({ ok: !$('Apply decision rules').first().json.blocked, result: $('Apply decision rules').first().json.result, status: $('Apply decision rules').first().json.chosen || null }) }}",
    options: { responseCode: 200 } }, pos(10, 1)),
];
const wf2connections = {
  "Decision Recorded": { main: [[link("Secret OK?")]] },
  "Secret OK?": { main: [[link("Get post")], [link("Reject")]] },
  "Get post": { main: [[link("Get latest decision")]] },
  "Get latest decision": { main: [[link("Apply decision rules")]] },
  "Apply decision rules": { main: [[link("Allowed?")]] },
  "Allowed?": { main: [[link("Update chosen version")], [link("Respond")]] },
  "Update chosen version": { main: [[link("Close other version")]] },
  "Close other version": { main: [[link("Regenerate?")]] },
  "Regenerate?": { main: [[link("Ask WF1 for a new version")], [link("Respond")]] },
  "Ask WF1 for a new version": { main: [[link("Respond")]] },
};
fs.writeFileSync("n8n/workflows/wf2-route-approval.json", JSON.stringify({
  id: "wf2RouteApproval1", name: "WF2 Route approval decision", active: true, nodes: wf2nodes, connections: wf2connections,
  settings: { executionOrder: "v1", saveDataSuccessExecution: "all", saveDataErrorExecution: "all" },
  pinData: {}, meta: { templateCredsSetupCompleted: true }, tags: [],
}, null, 2));
console.log(`wf2-route-approval.json: ${wf2nodes.length} nodes`);
