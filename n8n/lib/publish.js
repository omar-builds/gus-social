// Publish/export rules shared by the n8n WF3 Code node and the unit tests (process spec 6.5).
// The gate re-checks approvals from the database right before anything leaves the system (BR-01..04).

// Facebook only accepts scheduled posts between 10 minutes and 30 days out.
const MIN_SCHEDULE_MS = 10 * 60 * 1000;
const MAX_SCHEDULE_MS = 30 * 24 * 60 * 60 * 1000;

function needsCorporate(post) {
  return Boolean(post.uses_brand_assets) || post.platform.account_type === "corporate";
}

// approvals: every approval_record for this post. Returns { ok } or { ok: false, reason }.
function gate({ post, approvals, mode, scheduledTime, now }) {
  if (post.approval_status !== "approved") return { ok: false, reason: `This post isn't approved (it is ${post.approval_status}).` };
  const has = (tier) => approvals.some((a) => a.approval_tier === tier && (a.approval_action === "approve" || a.approval_action === "edit"));
  if (!has("store")) return { ok: false, reason: "No store-manager approval on record (BR-01, BR-02)." };
  if (needsCorporate(post) && !has("corporate")) return { ok: false, reason: "Waiting on corporate review (BR-03)." };
  if (post.platform.direct_publish && mode === "scheduled") {
    const t = new Date(scheduledTime).getTime();
    if (!Number.isFinite(t)) return { ok: false, reason: "Pick a date and time to schedule." };
    if (t - now < MIN_SCHEDULE_MS) return { ok: false, reason: "Facebook needs scheduled posts to be at least 10 minutes out." };
    if (t - now > MAX_SCHEDULE_MS) return { ok: false, reason: "Facebook only schedules up to 30 days ahead." };
  }
  return { ok: true, route: post.platform.direct_publish ? "facebook" : "export" };
}

// The text that goes on Facebook: caption, then the call to action if the caption doesn't already say it, then hashtags.
function facebookMessage(post) {
  const cta = (post.cta_text || "").trim();
  const inCaption = cta && post.caption_text.toLowerCase().includes(cta.toLowerCase().replace(/[.!]+$/, ""));
  return [post.caption_text.trim(), inCaption ? null : cta, post.hashtags || null].filter(Boolean).join("\n\n");
}

// Suggested posting time for the export package, in store time (refined by the M3B posting plan).
const BEST_HOUR = { instagram: 12, tiktok: 17, youtube: 18, facebook: 10 }; // research: FB 9-11am, IG 11am-1pm, TikTok 2-6pm (store closes ~9 PM)
function recommendedTime(platform, now) {
  const d = new Date(now + 24 * 60 * 60 * 1000);
  const day = d.toISOString().slice(0, 10);
  return `${day} ${String(BEST_HOUR[platform] || 12).padStart(2, "0")}:00 (Eastern)`;
}

if (typeof module !== "undefined") module.exports = { gate, facebookMessage, recommendedTime, needsCorporate, MIN_SCHEDULE_MS, MAX_SCHEDULE_MS };
