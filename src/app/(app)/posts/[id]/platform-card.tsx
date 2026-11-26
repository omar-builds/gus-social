"use client";
import { useState } from "react";
import { PostPreview } from "@/components/post-preview";
import type { Draft, MediaLink, PlatformName } from "@/lib/posts";

const LABEL: Record<PlatformName, string> = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube Shorts" };
// What the automatic check looked at for each platform (spec 6.4), shown as plain-language checks.
const CHECKS: Record<PlatformName, string[]> = {
  facebook: ["Names the Kennesaw store", "Local call to action", "0 to 2 hashtags", "No banned phrases"],
  instagram: ["Caption 150 characters or less", "5 to 10 hashtags incl. #GusKennesaw", "Different from other platforms", "No banned phrases"],
  tiktok: ["Hook 100 characters or less", "3 to 5 hashtags incl. #GusKennesaw", "Local call to action", "No banned phrases"],
  youtube: ["Title 100 characters or less", "Description 200+ characters", "Local call to action", "No banned phrases"],
};
const AI_LABEL: Record<string, string> = {
  "gemini-flash-latest": "Gemini Flash", "gemini-flash-lite-latest": "Gemini Flash-Lite", "saved-demo-copy": "Saved demo copy (AI was unavailable)",
};

export function PlatformCard({ platform, accountType, drafts, media }: { platform: PlatformName; accountType: string; drafts: Draft[]; media?: MediaLink }) {
  const [variant, setVariant] = useState(drafts[0]?.variant ?? "A");
  const draft = drafts.find((d) => d.variant === variant) ?? drafts[0];
  if (!draft) return null;
  const issues = draft.rule_issues;
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-stone-300 bg-white p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{LABEL[platform]}</h2>
        <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${accountType === "store_owned" ? "border-green-700 text-green-800" : "border-blue-700 text-blue-800"}`}>
          {accountType === "store_owned" ? "Store page · posts directly" : "Export to corporate"}
        </span>
      </header>
      <div role="tablist" aria-label={`${LABEL[platform]} versions`} className="grid grid-cols-2 gap-2">
        {drafts.map((d) => (
          <button key={d.variant} role="tab" aria-selected={d.variant === variant} onClick={() => setVariant(d.variant)}
            className={`rounded-md border py-2 text-sm font-semibold ${d.variant === variant ? "border-stone-900 bg-stone-900 text-white" : "border-stone-400 hover:bg-stone-100"}`}>
            Version {d.variant}
          </button>
        ))}
      </div>
      <PostPreview platform={platform} draft={draft} media={media} />
      <div className="border-t border-stone-200 pt-3 text-sm">
        {issues.length === 0 ? (
          <ul className="space-y-1 text-green-800">{CHECKS[platform].map((c) => <li key={c}>✓ {c}</li>)}</ul>
        ) : (
          <div className="rounded-md border border-amber-600 bg-amber-50 p-2 text-amber-900">
            <p className="font-semibold">Needs a fix before approving:</p>
            <ul className="list-disc pl-5">{issues.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        )}
        <p className="mt-2 text-xs text-stone-500">
          Written by {AI_LABEL[draft.ai_service] ?? draft.ai_service}
          {draft.auto_revised ? ", fixed after the automatic check" : ""}
          {draft.version_no > 1 ? ` · regenerated, round ${draft.version_no}` : ""}
          {draft.approval_status !== "pending_store" ? ` · ${draft.approval_status.replace("_", " ")}` : ""}
        </p>
      </div>
    </section>
  );
}
