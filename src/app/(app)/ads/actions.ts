"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { budgetMonth, checkBoost, decideAd, money } from "@/lib/ad-rules.mjs";
import { nowMs, todayInStore, utcMs } from "@/lib/store-time";

export type AdState = { ok?: boolean; message?: string };

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");
const boostSchema = z.object({
  publication_id: z.coerce.number().int().positive(),
  ad_objective: z.enum(["store_traffic", "local_awareness"]),
  daily_budget: z.coerce.number(),
  ad_start: date,
  ad_end: date,
  target_radius_mi: z.coerce.number().int(),
  placements: z.array(z.enum(["facebook_feed", "instagram_feed"])).min(1, "Pick at least one placement."),
});

const AD_COLUMNS = "ad_campaign_id, publication_id, ad_status, daily_budget, ad_start, ad_end";

// Manager boosts a published post (process spec 6.6, rows R1-R3). The request goes to corporate; nothing is
// spent until corporate approves (BR-14), and only live, fully approved posts qualify (BR-15).
export async function requestBoost(_prev: AdState, formData: FormData): Promise<AdState> {
  const user = await requireRole("store_manager");
  const parsed = boostSchema.safeParse({ ...Object.fromEntries(formData), placements: formData.getAll("placements") });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Something was missing from the form." };
  const v = parsed.data;
  const supabase = await createClient();

  const [{ data: pub }, { data: budget }, { data: forPost }] = await Promise.all([
    supabase.from("publication").select("publication_id, publish_method, publish_status, published_at").eq("publication_id", v.publication_id).maybeSingle(),
    supabase.from("ad_budget").select("budget_id, monthly_cap").eq("budget_month", budgetMonth(v.ad_start)).maybeSingle(),
    supabase.from("ad_campaign").select(AD_COLUMNS).eq("publication_id", v.publication_id),
  ]);
  const monthAds = budget ? (await supabase.from("ad_campaign").select(AD_COLUMNS).eq("budget_id", budget.budget_id)).data : [];

  const result = checkBoost({
    publication: pub && { ...pub, published_at: pub.published_at ? utcMs(pub.published_at) : null },
    request: v, budget, ads: monthAds ?? [], existingForPost: forPost ?? [], today: todayInStore(), now: nowMs(),
  });
  if (!result.ok || !budget) return { ok: false, message: result.message };

  const { error } = await supabase.from("ad_campaign").insert({
    publication_id: v.publication_id, budget_id: budget.budget_id, requested_by: user.user_id,
    ad_objective: v.ad_objective, daily_budget: v.daily_budget, ad_start: v.ad_start, ad_end: v.ad_end,
    target_radius_mi: v.target_radius_mi, ad_placements: v.placements.join(","), ad_status: "pending_corporate",
  });
  if (error) return { ok: false, message: `Couldn't save the request: ${error.message}` };
  revalidatePath("/ads");
  revalidatePath("/");
  return { ok: true, message: `Sent to corporate for budget approval: ${money(result.cost)} total. ${money(result.left)} of this month's cap would be left.` };
}

const capSchema = z.object({ budget_month: date, monthly_cap: z.coerce.number().min(0).max(5000) });

// Corporate sets the monthly ad cap (BR-14).
export async function setCap(_prev: AdState, formData: FormData): Promise<AdState> {
  const user = await requireRole("corporate_reviewer");
  const parsed = capSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Enter a cap between $0 and $5,000." };
  const supabase = await createClient();
  const { error } = await supabase.from("ad_budget").upsert(
    { budget_month: budgetMonth(parsed.data.budget_month), monthly_cap: parsed.data.monthly_cap, approved_by: user.user_id },
    { onConflict: "budget_month" },
  );
  if (error) return { ok: false, message: `Couldn't save the cap: ${error.message}` };
  revalidatePath("/ads");
  revalidatePath("/");
  return { ok: true, message: `Cap saved: ${money(parsed.data.monthly_cap)}.` };
}

const decideSchema = z.object({ ad_campaign_id: z.coerce.number().int().positive(), action: z.enum(["approve", "decline"]) });

// Corporate's budget decision (spec 6.6 rows R4/R5). Approval records a simulated launch: the Meta Marketing
// API call is designed only in the prototype.
export async function decideBoost(_prev: AdState, formData: FormData): Promise<AdState> {
  const user = await requireRole("corporate_reviewer");
  const parsed = decideSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Pick approve or decline." };
  const supabase = await createClient();
  const { data: ad } = await supabase.from("ad_campaign").select(`${AD_COLUMNS}, budget_id, ad_budget:budget_id(monthly_cap)`).eq("ad_campaign_id", parsed.data.ad_campaign_id).single();
  if (!ad) return { ok: false, message: "That request no longer exists." };
  const { data: monthAds } = await supabase.from("ad_campaign").select(AD_COLUMNS).eq("budget_id", ad.budget_id);
  const budget = ad.ad_budget as unknown as { monthly_cap: number };

  const result = decideAd({ ad, action: parsed.data.action, budget, ads: monthAds ?? [] });
  if (!result.ok) return { ok: false, message: result.message };
  const { error } = await supabase.from("ad_campaign")
    .update({ ad_status: result.status as "approved" | "declined", approved_by: user.user_id })
    .eq("ad_campaign_id", ad.ad_campaign_id).eq("ad_status", "pending_corporate");
  if (error) return { ok: false, message: `Couldn't save the decision: ${error.message}` };
  revalidatePath("/ads");
  revalidatePath("/");
  return result.status === "approved"
    ? { ok: true, message: `Approved ${money(result.cost)}. In the full system this order goes to Meta Ads Manager; the prototype records it as a simulated launch.` }
    : { ok: true, message: "Declined. The manager sees it on their Paid Ads screen." };
}
