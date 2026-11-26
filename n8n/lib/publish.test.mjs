// Unit tests for the publish gate (spec 6.5). Run: node --test n8n/lib/publish.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { gate, facebookMessage } = createRequire(import.meta.url)("./publish.js");

const now = Date.parse("2026-11-26T15:00:00Z");
const fb = { name: "facebook", account_type: "store_owned", direct_publish: true };
const ig = { name: "instagram", account_type: "corporate", direct_publish: false };
const post = (o = {}) => ({ approval_status: "approved", uses_brand_assets: false, platform: fb, caption_text: "Hi Kennesaw", cta_text: "Visit us", hashtags: "#GusKennesaw", ...o });
const store = { approval_tier: "store", approval_action: "approve" };
const corp = { approval_tier: "corporate", approval_action: "approve" };

test("unapproved or missing store approval is refused (BR-01, BR-02)", () => {
  assert.equal(gate({ post: post({ approval_status: "pending_store" }), approvals: [store], mode: "now", now }).ok, false);
  assert.match(gate({ post: post(), approvals: [], mode: "now", now }).reason, /store-manager/);
});

test("brand posts need corporate approval too (BR-03)", () => {
  assert.match(gate({ post: post({ uses_brand_assets: true }), approvals: [store], mode: "now", now }).reason, /corporate/);
  assert.equal(gate({ post: post({ uses_brand_assets: true }), approvals: [store, corp], mode: "now", now }).route, "facebook");
});

test("corporate accounts route to export, never to Facebook (BR-04)", () => {
  assert.equal(gate({ post: post({ platform: ig }), approvals: [store, corp], mode: "now", now }).route, "export");
});

test("Facebook scheduling window is 10 minutes to 30 days", () => {
  const at = (ms) => new Date(now + ms).toISOString();
  assert.equal(gate({ post: post(), approvals: [store], mode: "scheduled", scheduledTime: at(5 * 60e3), now }).ok, false);
  assert.equal(gate({ post: post(), approvals: [store], mode: "scheduled", scheduledTime: at(60 * 60e3), now }).ok, true);
  assert.equal(gate({ post: post(), approvals: [store], mode: "scheduled", scheduledTime: at(40 * 86400e3), now }).ok, false);
});

test("Facebook message adds the CTA only when the caption lacks it", () => {
  assert.equal(facebookMessage(post()), "Hi Kennesaw\n\nVisit us\n\n#GusKennesaw");
  assert.equal(facebookMessage(post({ caption_text: "Hi Kennesaw, visit us today" })), "Hi Kennesaw, visit us today\n\n#GusKennesaw");
});
