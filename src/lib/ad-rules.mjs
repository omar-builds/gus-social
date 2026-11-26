// Paid local ad rules (process spec 6.6 "Manage Paid Ads", BR-14, BR-15). Pure functions shared by the
// Paid Ads screen and its unit tests. Ads are simulated in the prototype: no Meta Marketing API call.

// Statuses that hold part of the monthly cap. A pending request reserves its money so two requests can't
// both fit under the same remaining amount.
export const RESERVING = ["pending_corporate", "approved", "running", "completed"];
export const COMMITTED = ["approved", "running", "completed"];
const DAY_MS = 86_400_000;
const round2 = (n) => Math.round(n * 100) / 100;

export function adDays(start, end) {
  return Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
}

// Planned spend for a request: daily budget x number of days (both dates count).
export function adCost(ad) {
  return round2(Number(ad.daily_budget) * adDays(ad.ad_start, ad.ad_end));
}

// An ad is charged to the month it starts in.
export function budgetMonth(date) {
  return `${date.slice(0, 7)}-01`;
}

export function sumCost(ads, statuses, excludeId) {
  return round2(ads.filter((a) => statuses.includes(a.ad_status) && a.ad_campaign_id !== excludeId).reduce((s, a) => s + adCost(a), 0));
}

export const money = (n) => `$${Number(n).toFixed(2).replace(/\.00$/, "")}`;

// C1: the post passed every approval tier and is live on the store's Facebook page. Publications only exist
// after WF3's approval gate, so a live direct publication means every tier approved it.
// publication.published_at is epoch ms here.
export function isBoostable(publication, now) {
  if (!publication || publication.publish_method !== "direct") return false;
  if (publication.publish_status === "published") return true;
  return publication.publish_status === "scheduled" && Boolean(publication.published_at) && publication.published_at <= now;
}

// Manager's boost request. Returns { ok:false, rule, message } or { ok:true, rule:'R3', status, cost, left }.
// ads = every ad already charged to that month's budget.
export function checkBoost({ publication, request, budget, ads, existingForPost = /** @type {{ ad_status: string }[]} */ ([]), today, now }) {
  if (!isBoostable(publication, now)) return { ok: false, rule: "R1", message: "Only published, approved posts can be boosted (BR-15)." };
  if (existingForPost.some((a) => ["pending_corporate", "approved", "running"].includes(a.ad_status)))
    return { ok: false, rule: "dup", message: "This post already has an ad request open. Wait for corporate's decision or for the ad to finish." };
  const daily = Number(request.daily_budget);
  if (!(daily >= 1 && daily <= 100)) return { ok: false, rule: "input", message: "Daily budget must be between $1 and $100." };
  if (request.ad_start < today) return { ok: false, rule: "input", message: "The ad can't start in the past." };
  if (request.ad_end < request.ad_start) return { ok: false, rule: "input", message: "The end date must be on or after the start date." };
  if (adDays(request.ad_start, request.ad_end) > 30) return { ok: false, rule: "input", message: "Keep a boost to 30 days or less." };
  const radius = Number(request.target_radius_mi);
  if (!(radius >= 1 && radius <= 25)) return { ok: false, rule: "input", message: "Radius must be 1 to 25 miles." };
  if (!budget) return { ok: false, rule: "no-cap", message: "Corporate hasn't set an ad cap for that month yet (BR-14)." };

  const cost = adCost(request);
  const left = round2(Number(budget.monthly_cap) - sumCost(ads, RESERVING));
  if (cost > left)
    return { ok: false, rule: "R2", message: `This boost costs ${money(cost)} but only ${money(Math.max(left, 0))} of the ${money(budget.monthly_cap)} monthly cap is left. Lower the daily budget or shorten the run.`, cost, left };
  return { ok: true, rule: "R3", status: "pending_corporate", cost, left: round2(left - cost) };
}

// Corporate's budget decision (rows R4/R5). Approval re-checks the cap against other approved ads in case
// corporate lowered it after the request came in.
export function decideAd({ ad, action, budget, ads }) {
  if (ad.ad_status !== "pending_corporate") return { ok: false, message: `This request was already decided (${ad.ad_status}).` };
  if (action === "decline") return { ok: true, rule: "R5", status: "declined" };
  if (action !== "approve") return { ok: false, message: "Pick approve or decline." };
  const cost = adCost(ad);
  const left = round2(Number(budget.monthly_cap) - sumCost(ads, COMMITTED, ad.ad_campaign_id));
  if (cost > left) return { ok: false, message: `Approving would pass the ${money(budget.monthly_cap)} cap (${money(Math.max(left, 0))} left). Raise the cap or decline.` };
  return { ok: true, rule: "R4", status: "approved", cost };
}
