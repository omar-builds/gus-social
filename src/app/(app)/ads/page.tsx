import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { adCost, adDays, COMMITTED, isBoostable, money, RESERVING, sumCost } from "@/lib/ad-rules.mjs";
import { daysAgoIso, formatStoreTime, nowMs, storeMonthStart, todayInStore, utcMs } from "@/lib/store-time";
import { BoostForm, CapForm, DecideButtons } from "./forms";

// Paid local ads (process 7.0, spec 6.6, BR-14, BR-15; M3A §4.5 boost panel). Ads are simulated: corporate's
// approval is recorded, but no Meta Marketing API call is made in the prototype.
type Ad = {
  ad_campaign_id: number; publication_id: number; budget_id: number; ad_status: string; ad_objective: string; daily_budget: number; ad_start: string; ad_end: string;
  target_radius_mi: number; ad_placements: string;
  requester: { full_name: string }; approver: { full_name: string } | null;
  publication: { platform_post_id: string | null; post: { caption_text: string } };
};
type Pub = { publication_id: number; publish_method: string; publish_status: string; published_at: string | null; platform_post_id: string | null; post: { caption_text: string; media_path: string | null } };

const STATUS: Record<string, { label: string; tone: string }> = {
  requested: { label: "Requested", tone: "border-amber-700 text-amber-800" },
  pending_corporate: { label: "Waiting on corporate", tone: "border-amber-700 text-amber-800" },
  approved: { label: "Approved · simulated launch", tone: "border-green-700 text-green-800" },
  running: { label: "Running", tone: "border-green-700 text-green-800" },
  completed: { label: "Completed", tone: "border-stone-500 text-stone-700" },
  declined: { label: "Declined", tone: "border-red-700 text-red-700" },
};
// Meta's Store Traffic objective needs several locations, so one store runs these as Traffic or Reach ads.
const OBJECTIVE: Record<string, string> = { store_traffic: "Store visits (Traffic ad)", local_awareness: "Local awareness (Reach ad)" };

function monthAfter(first: string): string {
  const d = new Date(`${first}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 1);
  return d.toISOString().slice(0, 10);
}
const monthLabel = (first: string) => new Date(`${first}T12:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const shortDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export default async function AdsPage({ searchParams }: PageProps<"/ads">) {
  const user = await getCurrentUser();
  if (user.user_role === "system_admin") redirect("/");
  const isManager = user.user_role === "store_manager";
  const params = await searchParams;
  const supabase = await createClient();
  const today = todayInStore();
  const now = nowMs();
  const thisMonth = storeMonthStart();
  const nextMonth = monthAfter(thisMonth);

  const [{ data: budgets }, { data: adRows }, { data: pubRows }] = await Promise.all([
    supabase.from("ad_budget").select("budget_id, budget_month, monthly_cap").in("budget_month", [thisMonth, nextMonth]),
    supabase.from("ad_campaign")
      .select("ad_campaign_id, publication_id, budget_id, ad_status, ad_objective, daily_budget, ad_start, ad_end, target_radius_mi, ad_placements, requester:requested_by(full_name), approver:approved_by(full_name), publication:publication_id(platform_post_id, post:post_id(caption_text))")
      .order("ad_campaign_id", { ascending: false }).limit(30),
    isManager
      ? supabase.from("publication").select("publication_id, publish_method, publish_status, published_at, platform_post_id, post:post_id(caption_text, media_path)")
          .eq("publish_method", "direct").in("publish_status", ["published", "scheduled"]).gte("published_at", daysAgoIso(30))
          .order("published_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const ads = (adRows ?? []) as unknown as Ad[];
  const pubs = (pubRows ?? []) as unknown as Pub[];

  const months = [thisMonth, nextMonth].map((m) => {
    const b = budgets?.find((x) => x.budget_month === m);
    const monthAds = b ? ads.filter((a) => a.budget_id === b.budget_id) : [];
    return {
      value: m, label: monthLabel(m), cap: b ? Number(b.monthly_cap) : null,
      committed: sumCost(monthAds, COMMITTED), reserved: sumCost(monthAds, RESERVING),
      left: b ? Math.max(Number(b.monthly_cap) - sumCost(monthAds, RESERVING), 0) : null,
    };
  });
  const capLeft = Object.fromEntries(months.map((m) => [m.value, m.left]));
  const pending = ads.filter((a) => a.ad_status === "pending_corporate");
  const openFor = new Set(ads.filter((a) => ["pending_corporate", "approved", "running"].includes(a.ad_status)).map((a) => a.publication_id));
  const focus = Number(params.pub) || null;

  const budgetCard = (
    <section className="rounded-lg border border-stone-300 bg-white p-4">
      <h2 className="font-semibold">Monthly ad cap (BR-14)</h2>
      <ul className="mt-2 space-y-3 text-sm">
        {months.map((m) => (
          <li key={m.value}>
            <p className="font-semibold">{m.label}</p>
            {m.cap == null ? (
              <p className="text-stone-600">No cap set yet{isManager ? ", so boosts starting this month can't be requested." : "."}</p>
            ) : (
              <>
                <div className="mt-1 h-3 overflow-hidden rounded-full border border-stone-400 bg-white" role="progressbar" aria-label={`${m.label} ad budget used`} aria-valuemin={0} aria-valuemax={m.cap} aria-valuenow={m.committed}>
                  <div className="h-full bg-blue-700" style={{ width: `${Math.min(m.committed / (m.cap || 1), 1) * 100}%` }} />
                </div>
                <p className="mt-1 text-xs text-stone-600">{money(m.committed)} approved · {money(m.reserved - m.committed)} waiting · {money(m.left ?? 0)} left of {money(m.cap)}</p>
              </>
            )}
          </li>
        ))}
      </ul>
      {!isManager && <div className="mt-4 border-t border-stone-200 pt-3"><CapForm months={months.map(({ value, label, cap }) => ({ value, label, cap }))} /></div>}
    </section>
  );

  const history = (
    <section className="rounded-lg border border-stone-300 bg-white p-4">
      <h2 className="font-semibold">Ad requests</h2>
      <ul className="mt-2 space-y-2">
        {ads.length === 0 && <li className="text-sm text-stone-500">No ad requests yet.</li>}
        {ads.filter((a) => isManager || a.ad_status !== "pending_corporate").map((a) => (
          <li key={a.ad_campaign_id} className="rounded-md border border-stone-200 p-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">{a.publication.post.caption_text}</span>
              <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS[a.ad_status].tone}`}>{STATUS[a.ad_status].label}</span>
            </div>
            <p className="mt-1 text-xs text-stone-500">
              {money(adCost(a))} · {shortDate(a.ad_start)}–{shortDate(a.ad_end)} · {a.target_radius_mi} mi
              {a.approver && a.ad_status !== "pending_corporate" ? ` · ${a.ad_status === "declined" ? "declined" : "approved"} by ${a.approver.full_name}` : ""}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Paid local ads</h1>
        <p className="text-sm text-stone-600">
          {isManager
            ? "Boost a post that's already live on the store page to reach people near the store. Corporate approves every dollar."
            : "The store asks to boost live posts; you approve the budget and set the monthly cap."}
          {" "}Prototype note: approved ads are recorded, not sent to Meta Ads Manager.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        {isManager ? (
          <section className="space-y-3">
            <h2 className="font-semibold">Posts on the store page (last 30 days)</h2>
            {pubs.length === 0 && <p className="rounded-lg border border-stone-300 bg-white p-6 text-stone-500">Nothing posted yet. Publish a post first; only live posts can be boosted (BR-15).</p>}
            {pubs.map((p) => {
              const boostable = isBoostable({ ...p, published_at: p.published_at ? utcMs(p.published_at) : null }, now);
              const hasOpen = openFor.has(p.publication_id);
              return (
                <article key={p.publication_id} className="rounded-lg border border-stone-300 bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 truncate font-semibold">{p.post.caption_text}</p>
                    <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${boostable ? "border-green-700 text-green-800" : "border-blue-700 text-blue-800"}`}>{boostable ? "Live" : "Scheduled"}</span>
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    {p.published_at ? `${boostable ? "Posted" : "Goes live"} ${formatStoreTime(p.published_at)}` : ""}
                    {p.platform_post_id && <> · <a className="font-semibold text-blue-700 underline" href={`https://www.facebook.com/${p.platform_post_id}`} target="_blank" rel="noreferrer">View on Facebook</a></>}
                  </p>
                  {!boostable ? (
                    <p className="mt-3 text-sm text-stone-600">You can boost this once it goes live (BR-15).</p>
                  ) : hasOpen ? (
                    <p className="mt-3 text-sm text-stone-600">This post already has an ad request open. See Ad requests.</p>
                  ) : (
                    <BoostForm publicationId={p.publication_id} today={today} capLeft={capLeft} open={focus === p.publication_id} />
                  )}
                </article>
              );
            })}
          </section>
        ) : (
          <section className="space-y-3">
            <h2 className="font-semibold">Waiting on your budget decision ({pending.length})</h2>
            {pending.length === 0 && <p className="rounded-lg border border-stone-300 bg-white p-6 text-stone-500">No ad requests are waiting.</p>}
            {pending.map((a) => {
              const m = months.find((x) => x.value === `${a.ad_start.slice(0, 7)}-01`);
              return (
                <article key={a.ad_campaign_id} className="rounded-lg border border-stone-300 bg-white p-4">
                  <p className="font-semibold">{a.publication.post.caption_text}</p>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
                    <div><dt className="text-xs text-stone-500">Total</dt><dd className="font-semibold">{money(adCost(a))}</dd></div>
                    <div><dt className="text-xs text-stone-500">Daily × days</dt><dd>{money(a.daily_budget)} × {adDays(a.ad_start, a.ad_end)}</dd></div>
                    <div><dt className="text-xs text-stone-500">Dates</dt><dd>{shortDate(a.ad_start)}–{shortDate(a.ad_end)}</dd></div>
                    <div><dt className="text-xs text-stone-500">Goal</dt><dd>{OBJECTIVE[a.ad_objective]}</dd></div>
                    <div><dt className="text-xs text-stone-500">Area</dt><dd>{a.target_radius_mi} miles around the store</dd></div>
                    <div><dt className="text-xs text-stone-500">Placements</dt><dd>{a.ad_placements.split(",").map((s) => s.replace("_feed", "")).join(" + ")}</dd></div>
                  </dl>
                  <p className="mt-2 text-xs text-stone-600">
                    Requested by {a.requester.full_name}
                    {m?.cap != null && ` · ${money(m.cap - m.committed)} of the ${money(m.cap)} ${m.label} cap is unspent before this`}
                    {a.publication.platform_post_id && <> · <a className="font-semibold text-blue-700 underline" href={`https://www.facebook.com/${a.publication.platform_post_id}`} target="_blank" rel="noreferrer">See the post</a></>}
                  </p>
                  <DecideButtons adId={a.ad_campaign_id} />
                </article>
              );
            })}
          </section>
        )}
        <aside className="space-y-5">
          {budgetCard}
          {history}
        </aside>
      </div>
    </div>
  );
}
