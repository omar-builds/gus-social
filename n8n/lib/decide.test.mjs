// Unit tests for approval routing (specs 6.1, 6.2, 3.4). Run: node --test n8n/lib/decide.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { decide } = createRequire(import.meta.url)("./decide.js");

const post = (o = {}) => ({ post_id: 1, content_id: 9, approval_status: "pending_store", uses_brand_assets: false, regen_count: 0,
  platform: { name: "facebook", account_type: "store_owned" }, ...o });
const store = (action, fb) => ({ approval_tier: "store", approval_action: action, reviewer_feedback: fb });
const corp = (action, fb) => ({ approval_tier: "corporate", approval_action: action, reviewer_feedback: fb });

test("unbranded store Facebook post skips corporate (spec 6.2 R4)", () => {
  const r = decide({ post: post(), decision: store("approve"), consents: [] });
  assert.equal(r.chosen, "approved");
  assert.equal(r.others, "rejected");
});

test("brand assets or corporate account go to corporate (BR-03, BR-04)", () => {
  assert.equal(decide({ post: post({ uses_brand_assets: true }), decision: store("approve"), consents: [] }).chosen, "pending_corporate");
  assert.equal(decide({ post: post({ platform: { name: "instagram", account_type: "corporate" } }), decision: store("edit"), consents: [] }).chosen, "pending_corporate");
});

test("missing employee consent blocks approval (BR-06, spec 6.1 R2)", () => {
  const r = decide({ post: post(), decision: store("approve"), consents: [{ consent_state: "missing" }] });
  assert.equal(r.blocked, true);
  assert.match(r.result, /consent/);
});

test("regenerate asks WF1 for a new version, capped at 3 (spec 6.1 R5/R6)", () => {
  const r = decide({ post: post(), decision: store("regenerate", "mention pie"), consents: [] });
  assert.deepEqual(r.regenerate, { content_id: 9, platform: "facebook", feedback: "mention pie" });
  assert.equal(decide({ post: post({ regen_count: 3 }), decision: store("regenerate", "x"), consents: [] }).blocked, true);
});

test("reject closes both versions (spec 6.1 R7)", () => {
  const r = decide({ post: post(), decision: store("reject", "off brand"), consents: [] });
  assert.equal(r.chosen, "rejected");
  assert.equal(r.regenerate, undefined);
});

test("corporate approve / return / reject (spec 3.4)", () => {
  const p = post({ approval_status: "pending_corporate", uses_brand_assets: true });
  assert.equal(decide({ post: p, decision: corp("approve"), consents: [] }).chosen, "approved");
  assert.ok(decide({ post: p, decision: corp("regenerate", "tone down"), consents: [] }).regenerate);
  assert.equal(decide({ post: p, decision: corp("reject", "no"), consents: [] }).chosen, "rejected");
});

test("decisions on the wrong tier are refused", () => {
  assert.equal(decide({ post: post(), decision: corp("approve"), consents: [] }).blocked, true);
  assert.equal(decide({ post: post({ approval_status: "approved" }), decision: store("approve"), consents: [] }).blocked, true);
});
