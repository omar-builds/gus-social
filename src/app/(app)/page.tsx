import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIES } from "@/lib/content-options";
import { adCost, COMMITTED, money, RESERVING, sumCost } from "@/lib/ad-rules.mjs";
import { formatStoreShort, nowMs, storeHour, storeMonthStart, storeMonthStartUtc, storeWeekStartUtc, todayInStore, utcMs } from "@/lib/store-time";

// Home dashboard (FR-DR-01, FR-DR-05, FR-DR-06, BR-09, BR-14; M3A wireframe 4.1).
const categoryLabel = Object.fromEntries(CATEGORIES);
const CHIP: Record<string, string> = { facebook: "FB", instagram: "IG", tiktok: "TT", youtube: "YT" };
const WEEKLY_GOAL = 3; // BR-09
const WEEK_MS = 7 * 86_400_000;
const IMAGE = ["jpeg", "png"];

type Pub = { publication_id: number; publish_method: string; publish_status: string; published_at: string | null; post: { content_id: number } };
type ContentRow = {
  content_id: number; content_category: string; post_text: string; status: string; target_platforms: string[]; created_at: string; generation_note: string | null;
  content_media: { file_path: string; media_type: string }[]; generated_post: { approval_status: string }[];
};
type Badge = { label: string; tone: string; rank: number };

const TONE = {
  amber: "border-amber-700 text-amber-800",
  green: "border-green-700 text-green-800",
  blue: "border-blue-700 text-blue-800",
  red: "border-red-700 text-red-700",
  dark: "border-stone-900 text-stone-900",
  grey: "border-stone-400 text-stone-600",
};

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const supabase = await createClient();
  const isManager = user.user_role === "store_manager";
  const isCorporate = user.user_role === "corporate_reviewer";

  const now = nowMs();
  const weekStart = storeWeekStartUtc();
  const weekStartMs = utcMs(weekStart);
  const monthStartMs = utcMs(storeMonthStartUtc());
  const today = todayInStore();

  const [drafts, pending, pubsRes, contentRes, budgetRes, campaignsRes] = await Promise.all([
    supabase.from("content").select("content_id", { count: "exact", head: true }).eq("status", "draft"),
    supabase.from("generated_post").select("content_id, platform_id, version_no, approval_status").in("approval_status", ["pending_store", "pending_corporate"]),
    supabase.from("publication").select("publication_id, publish_method, publish_status, published_at, post:post_id(content_id)")
      .or(`published_at.gte.${storeMonthStartUtc()},publish_status.eq.scheduled`),
    supabase.from("content")
      .select("content_id, content_category, post_text, status, target_platforms, created_at, generation_note, content_media(file_path, media_type), generated_post(approval_status)")
      .order("created_at", { ascending: false }).limit(30),
    supabase.from("ad_budget").select("budget_id, monthly_cap, ad_campaign(ad_campaign_id, ad_status, daily_budget, ad_start, ad_end, ad_reach, ad_clicks, ad_spend, publication:publication_id(post:post_id(caption_text)))")
      .eq("budget_month", storeMonthStart()).maybeSingle(),
    supabase.from("campaign").select("campaign_id, name, start_date, end_date").order("start_date", { ascending: false }).limit(3),
  ]);

  // Status counts: one queue item = one platform's A/B pair, same as the Approvals screen.
  const queue = new Map<string, string>();
  for (const p of pending.data ?? []) queue.set(`${p.content_id}-${p.platform_id}-${p.version_no}`, p.approval_status);
  const waitStore = [...queue.values()].filter((s) => s === "pending_store").length;
  const waitCorp = queue.size - waitStore;

  const pubs = (pubsRes.data ?? []) as unknown as Pub[];
  const when = (p: Pub) => (p.published_at ? utcMs(p.published_at) : 0);
  const live = (p: Pub) => p.publish_method === "direct" && (p.publish_status === "published" || (p.publish_status === "scheduled" && when(p) <= now));
  const upcoming = pubs.filter((p) => p.publish_status === "scheduled" && when(p) > now).sort((a, b) => when(a) - when(b));
  const postedMonth = pubs.filter((p) => live(p) && when(p) >= monthStartMs).length;
  const exportedMonth = pubs.filter((p) => p.publish_status === "exported" && when(p) >= monthStartMs).length;

  // Posting goal: distinct posts going out on the store page this Mon-Sun, posted or scheduled (BR-09).
  const thisWeek = (p: Pub) => when(p) >= weekStartMs && when(p) < weekStartMs + WEEK_MS;
  const goalDone = new Set(pubs.filter((p) => p.publish_method === "direct" && p.publish_status !== "failed" && thisWeek(p)).map((p) => p.post.content_id)).size;

  // This week's list: anything created this week, going out this week, or still in progress.
  const byContent = new Map<number, Pub[]>();
  for (const p of pubs) byContent.set(p.post.content_id, [...(byContent.get(p.post.content_id) ?? []), p]);
  const rows = ((contentRes.data ?? []) as unknown as ContentRow[]).map((c) => {
    const cp = byContent.get(c.content_id) ?? [];
    return { c, cp, badge: badgeFor(c, cp, now, isCorporate), whenLabel: whenFor(c, cp, now) };
  }).filter(({ c, cp, badge }) => utcMs(c.created_at) >= weekStartMs || cp.some(thisWeek) || badge.rank <= 4)
    .slice(0, 8);

  const imagePaths = rows.map((r) => r.c.content_media.find((m) => IMAGE.includes(m.media_type))?.file_path).filter((p): p is string => Boolean(p));
  const thumbs = new Map<string, string>();
  if (imagePaths.length) {
    const { data } = await supabase.storage.from("media").createSignedUrls(imagePaths, 3600);
    for (const s of data ?? []) if (s.path && s.signedUrl) thumbs.set(s.path, s.signedUrl);
  }

  // Paid ads this month (BR-14). Ads are simulated, so "running" = approved and inside its dates.
  const budget = budgetRes.data;
  type Ad = { ad_campaign_id: number; ad_status: string; daily_budget: number; ad_start: string; ad_end: string; ad_clicks: number; publication: { post: { caption_text: string } } };
  const ads = (budget?.ad_campaign ?? []) as unknown as Ad[];
  const running = ads.filter((a) => COMMITTED.includes(a.ad_status) && a.ad_start <= today && a.ad_end >= today);
  const committed = sumCost(ads, COMMITTED);
  const reserved = sumCost(ads, RESERVING);
  const pendingAds = ads.filter((a) => a.ad_status === "pending_corporate");
  const monthName = new Date(`${storeMonthStart()}T12:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" });

  const hour = storeHour();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const counts = [
    { label: "Drafts", value: drafts.count ?? 0, color: "text-stone-900", note: "saved, not sent to the AI" },
    isCorporate
      ? { label: "Awaiting your review", value: waitCorp, color: "text-amber-700", note: `${waitStore} still with the store` }
      : { label: "Awaiting approval", value: waitStore + waitCorp, color: "text-amber-700", note: `${waitStore} need ${isManager ? "you" : "the store"} · ${waitCorp} at corporate` },
    { label: "Scheduled", value: upcoming.length, color: "text-blue-800", note: upcoming[0]?.published_at ? `next: ${formatStoreShort(upcoming[0].published_at)}` : "nothing queued" },
    { label: `Posted (${monthName})`, value: postedMonth, color: "text-green-800", note: "on the store Facebook page" },
    { label: `Sent to corporate (${monthName})`, value: exportedMonth, color: "text-blue-800", note: "Instagram, TikTok, YouTube packages" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{greeting}. Here&apos;s your week.</h1>
          <p className="text-sm text-stone-500">Gus&apos;s World Famous Fried Chicken · Kennesaw</p>
        </div>
        {isManager && <Link href="/create" className="rounded-md bg-stone-900 px-5 py-3 font-semibold text-white">+ Create Content</Link>}
        {isCorporate && <Link href="/approvals" className="rounded-md bg-stone-900 px-5 py-3 font-semibold text-white">Open review queue ({waitCorp})</Link>}
      </div>

      {params.offline && (
        <p role="alert" className="rounded-md border border-amber-700 bg-amber-50 px-4 py-3 font-semibold text-amber-900">
          Your post is saved as a draft, but the AI service isn&apos;t running right now. Start n8n and try again.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,1.4fr)]">
        {counts.map((k) => (
          <div key={k.label} className="rounded-lg border border-stone-300 bg-white p-4">
            <p className="text-sm font-semibold text-stone-600">{k.label}</p>
            <p className={`mt-1 text-3xl font-bold ${k.color}`}>{k.value}</p>
            <p className="mt-1 text-xs text-stone-500">{k.note}</p>
          </div>
        ))}
        <div className="rounded-lg border border-stone-300 bg-stone-50 p-4 sm:col-span-2 lg:col-span-1">
          <p className="text-sm font-semibold">Posting goal: {WEEKLY_GOAL} per week</p>
          <div className="mt-3 h-3 overflow-hidden rounded-full border border-stone-400 bg-white" role="progressbar" aria-valuemin={0} aria-valuemax={WEEKLY_GOAL} aria-valuenow={goalDone} aria-label="Posts this week">
            <div className={`h-full ${goalDone >= WEEKLY_GOAL ? "bg-green-700" : "bg-amber-600"}`} style={{ width: `${Math.min(goalDone / WEEKLY_GOAL, 1) * 100}%` }} />
          </div>
          <p className="mt-2 text-xs text-stone-600">
            {goalDone} of {WEEKLY_GOAL} this week{goalDone >= WEEKLY_GOAL ? " · goal met" : ` · ${WEEKLY_GOAL - goalDone} to go`}
          </p>
          <p className="text-xs text-stone-500">Counts posts on the store page, posted or scheduled, Mon to Sun.</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="rounded-lg border border-stone-300 bg-white">
          <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">This week</h2>
          {rows.length ? (
            <ul className="divide-y divide-stone-100">
              {rows.map(({ c, badge, whenLabel }) => {
                const img = c.content_media.find((m) => IMAGE.includes(m.media_type))?.file_path;
                const thumb = img ? thumbs.get(img) : undefined;
                return (
                  <li key={c.content_id}>
                    <Link href={`/posts/${c.content_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-stone-50">
                      {thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                        <img src={thumb} alt="" className="h-11 w-14 shrink-0 rounded object-cover" />
                      ) : (
                        <span className="flex h-11 w-14 shrink-0 items-center justify-center rounded bg-stone-100 text-[10px] text-stone-500">{c.content_media.length ? "Video" : "Text"}</span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{c.post_text}</span>
                        <span className="block text-xs text-stone-500">{categoryLabel[c.content_category]}</span>
                      </span>
                      <span className="flex gap-1">
                        {c.target_platforms.map((p) => <span key={p} className="rounded border border-stone-400 px-1.5 py-0.5 text-[11px] font-semibold text-stone-600" title={p}>{CHIP[p] ?? p}</span>)}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.tone}`}>{badge.label}</span>
                      <span className="w-28 text-right text-xs text-stone-500">{whenLabel}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-6 text-stone-500">Nothing this week yet.{isManager && " Tap Create Content to start one."}</p>
          )}
          <p className="border-t border-stone-100 px-4 py-2 text-xs text-stone-500">Tap a post to open it. Badges always say the status in words, not just color.</p>
        </section>

        <aside className="space-y-5">
          <section className="rounded-lg border border-stone-300 bg-white p-4">
            <h2 className="font-semibold">Paid local ads</h2>
            {budget ? (
              <>
                <p className="mt-2 text-sm">{running.length ? `${running.length} running · '${truncate(running[0].publication.post.caption_text, 28)}'` : "No ads running right now"}</p>
                <p className="mt-2 text-xs text-stone-600">{monthName} approved spend: {money(committed)} of {money(budget.monthly_cap)} cap (BR-14)</p>
                <div className="mt-1 h-3 overflow-hidden rounded-full border border-stone-400 bg-white" role="progressbar" aria-label="Ad budget used" aria-valuemin={0} aria-valuemax={Number(budget.monthly_cap)} aria-valuenow={committed}>
                  <div className="h-full bg-blue-700" style={{ width: `${Math.min(committed / Number(budget.monthly_cap || 1), 1) * 100}%` }} />
                </div>
                <p className="mt-2 text-xs text-stone-500">
                  {pendingAds.length ? `${pendingAds.length} request(s) waiting on corporate (${money(pendingAds.reduce((s, a) => s + adCost(a), 0))}) · ` : ""}
                  {money(Math.max(Number(budget.monthly_cap) - reserved, 0))} left to request
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-stone-600">Corporate hasn&apos;t set this month&apos;s ad cap yet.</p>
            )}
            {(isManager || isCorporate) && <Link href="/ads" className="mt-3 inline-block rounded-md border border-stone-900 px-4 py-2 text-sm font-semibold">View ads</Link>}
          </section>

          <section className="rounded-lg border border-stone-300 bg-white p-4">
            <h2 className="font-semibold">Recent campaigns</h2>
            {campaignsRes.data?.length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {campaignsRes.data.map((k) => (
                  <li key={k.campaign_id}>• {k.name} · {shortDate(k.start_date)}{k.end_date ? `–${shortDate(k.end_date)}` : " · ongoing"}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-stone-600">No campaigns yet. Adding promo details on Create starts one.</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

// One status per post, most urgent first (FR-DR-05 shows which approval tier it waits on, FR-DR-06 exports).
function badgeFor(c: ContentRow, pubs: Pub[], now: number, isCorporate: boolean): Badge {
  const s = new Set(c.generated_post.map((p) => p.approval_status));
  const at = (p: Pub) => (p.published_at ? utcMs(p.published_at) : 0);
  if (pubs.some((p) => p.publish_status === "failed")) return { label: "Publish failed", tone: TONE.red, rank: 0 };
  if (s.has("pending_store")) return isCorporate ? { label: "Store review", tone: TONE.amber, rank: 3 } : { label: "Awaiting you", tone: TONE.amber, rank: 1 };
  if (s.has("pending_corporate")) return isCorporate ? { label: "Awaiting you", tone: TONE.amber, rank: 1 } : { label: "Corporate review", tone: TONE.amber, rank: 3 };
  if (s.has("approved")) return { label: "Approved · ready", tone: TONE.green, rank: 2 };
  if (c.status === "generating" || c.status === "submitted") return { label: "AI writing…", tone: TONE.grey, rank: 4 };
  if (c.status === "draft") return { label: "Draft", tone: TONE.dark, rank: 4 };
  if (pubs.some((p) => p.publish_status === "scheduled" && at(p) > now)) return { label: "Scheduled", tone: TONE.blue, rank: 5 };
  if (s.has("published")) return { label: "Published", tone: TONE.green, rank: 6 };
  if (s.has("exported")) return { label: "Sent to corporate", tone: TONE.blue, rank: 6 };
  return { label: "Closed", tone: TONE.grey, rank: 7 };
}

function whenFor(c: ContentRow, pubs: Pub[], now: number): string {
  const at = (p: Pub) => (p.published_at ? utcMs(p.published_at) : 0);
  const next = pubs.filter((p) => p.publish_status === "scheduled" && at(p) > now).sort((a, b) => at(a) - at(b))[0];
  if (next?.published_at) return formatStoreShort(next.published_at);
  const posted = pubs.filter((p) => p.publish_method === "direct" && p.publish_status !== "failed" && p.published_at).sort((a, b) => at(b) - at(a))[0];
  if (posted?.published_at) return `Posted ${formatStoreShort(posted.published_at)}`;
  if (pubs.some((p) => p.publish_status === "exported")) return "Sent to corporate";
  return `Created ${formatStoreShort(c.created_at)}`;
}

function shortDate(d: string): string {
  return new Date(`${d}T12:00:00Z`).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
