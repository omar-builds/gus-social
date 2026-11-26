"use client";
import { useActionState, useState } from "react";
import { decideBoost, requestBoost, setCap, type AdState } from "./actions";

function Message({ state }: { state: AdState }) {
  if (!state.message) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={`mt-3 rounded-md border px-3 py-2 text-sm font-semibold ${state.ok ? "border-green-700 bg-green-50 text-green-800" : "border-red-700 bg-red-50 text-red-700"}`}>
      {state.message}
    </p>
  );
}

const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

// Boost panel (M3A §4.5): daily budget, dates, radius, placements, with the remaining cap shown before sending.
// capLeft maps "YYYY-MM-01" to the money still free that month (null = corporate hasn't set a cap).
export function BoostForm({ publicationId, today, capLeft, open }: { publicationId: number; today: string; capLeft: Record<string, number | null>; open?: boolean }) {
  const [state, action, pending] = useActionState<AdState, FormData>(requestBoost, {});
  const [daily, setDaily] = useState(10);
  const [start, setStart] = useState(addDays(today, 1));
  const [end, setEnd] = useState(addDays(today, 4));
  const days = Math.max(Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1, 0);
  const cost = Math.round(daily * days * 100) / 100;
  const left = capLeft[`${start.slice(0, 7)}-01`];
  const over = left != null && cost > left;

  return (
    <details open={open} className="mt-3 rounded-md border border-stone-300 bg-stone-50">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Boost as a paid local ad</summary>
      <form action={action} className="space-y-3 border-t border-stone-200 p-3 text-sm">
        <input type="hidden" name="publication_id" value={publicationId} />
        <div className="flex flex-wrap gap-3">
          <label className="text-xs text-stone-600">Daily budget ($)
            <input type="number" name="daily_budget" min={1} max={100} step="1" value={daily} onChange={(e) => setDaily(Number(e.target.value))} className="mt-1 block w-24 rounded-md border border-stone-400 bg-white px-2 py-1.5" />
          </label>
          <label className="text-xs text-stone-600">Start
            <input type="date" name="ad_start" min={today} value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 block rounded-md border border-stone-400 bg-white px-2 py-1.5" />
          </label>
          <label className="text-xs text-stone-600">End
            <input type="date" name="ad_end" min={start} value={end} onChange={(e) => setEnd(e.target.value)} className="mt-1 block rounded-md border border-stone-400 bg-white px-2 py-1.5" />
          </label>
          <label className="text-xs text-stone-600">Radius (miles)
            <input type="number" name="target_radius_mi" min={1} max={25} defaultValue={5} className="mt-1 block w-20 rounded-md border border-stone-400 bg-white px-2 py-1.5" />
          </label>
          <label className="text-xs text-stone-600">Goal
            <select name="ad_objective" defaultValue="store_traffic" className="mt-1 block rounded-md border border-stone-400 bg-white px-2 py-1.5">
              <option value="store_traffic">Get people to the store (clicks for directions)</option>
              <option value="local_awareness">Local awareness (reach nearby people)</option>
            </select>
          </label>
        </div>
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-1 text-xs text-stone-600">Placements (ads from the store page can run in Instagram feeds too)</legend>
          <label className="flex items-center gap-2"><input type="checkbox" name="placements" value="facebook_feed" defaultChecked /> Facebook feed</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="placements" value="instagram_feed" defaultChecked /> Instagram feed</label>
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <p className={`text-sm ${over ? "font-semibold text-red-700" : "text-stone-700"}`}>
            {days > 0 ? `${money(daily)} × ${days} day${days === 1 ? "" : "s"} = ${money(cost)}` : "Pick an end date after the start"}
            {" · "}
            {left == null ? "no cap set for that month yet" : `${money(left)} left in that month's cap`}
          </p>
          <button disabled={pending} className="ml-auto rounded-md bg-stone-900 px-5 py-2 font-semibold text-white disabled:opacity-60">{pending ? "Sending…" : "Send to corporate"}</button>
        </div>
        <Message state={state} />
      </form>
    </details>
  );
}

export function CapForm({ months }: { months: { value: string; label: string; cap: number | null }[] }) {
  const [state, action, pending] = useActionState<AdState, FormData>(setCap, {});
  const [month, setMonth] = useState(months[0].value);
  const current = months.find((m) => m.value === month);
  return (
    <form action={action} className="space-y-2 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-stone-600">Month
          <select name="budget_month" value={month} onChange={(e) => setMonth(e.target.value)} className="mt-1 block rounded-md border border-stone-400 px-2 py-1.5">
            {months.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-stone-600">Monthly cap ($)
          <input key={month} type="number" name="monthly_cap" min={0} max={5000} step="1" defaultValue={current?.cap ?? 150} className="mt-1 block w-28 rounded-md border border-stone-400 px-2 py-1.5" />
        </label>
        <button disabled={pending} className="rounded-md bg-stone-900 px-4 py-2 font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save cap"}</button>
      </div>
      <Message state={state} />
    </form>
  );
}

export function DecideButtons({ adId }: { adId: number }) {
  const [state, action, pending] = useActionState<AdState, FormData>(decideBoost, {});
  return (
    <form action={action} className="mt-3">
      <input type="hidden" name="ad_campaign_id" value={adId} />
      <div className="flex gap-2">
        <button name="action" value="approve" disabled={pending} className="rounded-md bg-green-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Approve budget</button>
        <button name="action" value="decline" disabled={pending} className="rounded-md border border-red-700 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-60">Decline</button>
      </div>
      <Message state={state} />
    </form>
  );
}
