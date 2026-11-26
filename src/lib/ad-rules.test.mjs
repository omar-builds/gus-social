import { test } from "node:test";
import assert from "node:assert/strict";
import { adCost, adDays, budgetMonth, checkBoost, decideAd, isBoostable } from "./ad-rules.mjs";

const now = Date.parse("2026-11-26T15:00:00Z");
const live = { publish_method: "direct", publish_status: "published", published_at: now - 3600_000 };
const req = { daily_budget: 10, ad_start: "2026-11-27", ad_end: "2026-11-30", target_radius_mi: 5 };
const budget = { budget_id: 1, monthly_cap: 150 };
const base = { publication: live, request: req, budget, ads: [], today: "2026-11-26", now };

test("cost is daily budget times days, both dates counted; charged to the start month", () => {
  assert.equal(adDays("2026-11-27", "2026-11-30"), 4);
  assert.equal(adCost(req), 40);
  assert.equal(budgetMonth("2026-11-27"), "2026-11-01");
});

test("R1: exports, failures, and future scheduled posts can't be boosted (BR-15)", () => {
  assert.equal(checkBoost({ ...base, publication: { ...live, publish_method: "export", publish_status: "exported" } }).rule, "R1");
  assert.equal(checkBoost({ ...base, publication: { ...live, publish_status: "failed" } }).rule, "R1");
  assert.equal(checkBoost({ ...base, publication: { ...live, publish_status: "scheduled", published_at: now + 3600_000 } }).rule, "R1");
  assert.equal(checkBoost({ ...base, publication: null }).rule, "R1");
  assert.equal(isBoostable({ ...live, publish_status: "scheduled", published_at: now - 1 }, now), true);
});

test("R2: over the remaining cap is refused with the amount left; pending requests reserve money", () => {
  const ads = [{ ad_campaign_id: 7, ad_status: "approved", daily_budget: 20, ad_start: "2026-11-20", ad_end: "2026-11-24" }, // $100
               { ad_campaign_id: 8, ad_status: "declined", daily_budget: 50, ad_start: "2026-11-20", ad_end: "2026-11-24" }];
  const r = checkBoost({ ...base, ads, request: { ...req, daily_budget: 15 } }); // $60 > $50 left
  assert.equal(r.rule, "R2");
  assert.match(r.message, /only \$50 of the \$150/);
  assert.equal(checkBoost({ ...base, ads }).rule, "R3"); // $40 fits
  const pending = [{ ad_campaign_id: 9, ad_status: "pending_corporate", daily_budget: 30, ad_start: "2026-11-27", ad_end: "2026-11-30" }]; // $120
  assert.equal(checkBoost({ ...base, ads: pending }).rule, "R2");
});

test("R3: a valid request goes to corporate; no cap, duplicates, and bad input are refused", () => {
  const ok = checkBoost(base);
  assert.deepEqual([ok.ok, ok.status, ok.cost, ok.left], [true, "pending_corporate", 40, 110]);
  assert.equal(checkBoost({ ...base, budget: null }).rule, "no-cap");
  assert.equal(checkBoost({ ...base, existingForPost: [{ ad_status: "pending_corporate" }] }).rule, "dup");
  assert.equal(checkBoost({ ...base, existingForPost: [{ ad_status: "declined" }] }).rule, "R3");
  assert.equal(checkBoost({ ...base, request: { ...req, ad_start: "2026-11-25" } }).rule, "input");
  assert.equal(checkBoost({ ...base, request: { ...req, daily_budget: 0 } }).rule, "input");
});

test("R4/R5: corporate approves within the cap, declines anytime, can't decide twice", () => {
  const ad = { ad_campaign_id: 1, ad_status: "pending_corporate", ...req };
  assert.equal(decideAd({ ad, action: "approve", budget, ads: [ad] }).status, "approved");
  assert.equal(decideAd({ ad, action: "decline", budget, ads: [ad] }).status, "declined");
  assert.equal(decideAd({ ad, action: "approve", budget: { monthly_cap: 30 }, ads: [ad] }).ok, false);
  assert.equal(decideAd({ ad: { ...ad, ad_status: "approved" }, action: "approve", budget, ads: [] }).ok, false);
});
