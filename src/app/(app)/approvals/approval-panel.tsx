"use client";
import { useActionState, useState } from "react";
import { PostPreview } from "@/components/post-preview";
import type { Draft, MediaLink, PlatformName } from "@/lib/posts";
import { decidePost, type DecisionState } from "./actions";

const AI_LABEL: Record<string, string> = { "gemini-flash-latest": "Gemini Flash", "gemini-flash-lite-latest": "Gemini Flash-Lite", "saved-demo-copy": "saved demo copy" };

type Props = {
  tier: "store" | "corporate"; platform: PlatformName; accountType: string; drafts: (Draft & { regen_count: number; auto_revised: boolean })[];
  media?: MediaLink; postText: string; consents: { state: string; name: string }[];
};

export function ApprovalPanel({ tier, platform, accountType, drafts, media, postText, consents }: Props) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(decidePost, {});
  const [variant, setVariant] = useState(drafts[0].variant);
  const draft = drafts.find((d) => d.variant === variant) ?? drafts[0];
  const [text, setText] = useState({ caption_text: draft.caption_text, hashtags: draft.hashtags ?? "", hook_text: draft.hook_text ?? "", yt_title: draft.yt_title ?? "", yt_description: draft.yt_description ?? "", cta_text: draft.cta_text });
  const edited = text.caption_text !== draft.caption_text || text.hashtags !== (draft.hashtags ?? "") || text.hook_text !== (draft.hook_text ?? "") ||
    text.yt_title !== (draft.yt_title ?? "") || text.yt_description !== (draft.yt_description ?? "") || text.cta_text !== draft.cta_text;
  const needsCorporate = draft.uses_brand_assets || accountType === "corporate";
  const consentMissing = consents.some((c) => c.state !== "on_file");
  const regensLeft = 3 - (draft.regen_count ?? 0);


  function pick(v: "A" | "B") {
    const d = drafts.find((x) => x.variant === v)!;
    setVariant(v);
    setText({ caption_text: d.caption_text, hashtags: d.hashtags ?? "", hook_text: d.hook_text ?? "", yt_title: d.yt_title ?? "", yt_description: d.yt_description ?? "", cta_text: d.cta_text });
  }
  const preview = { ...draft, caption_text: text.caption_text, hashtags: text.hashtags || null, hook_text: text.hook_text || null, yt_title: text.yt_title || null, yt_description: text.yt_description || null, cta_text: text.cta_text };
  const field = "mt-1 w-full rounded-md border border-stone-400 bg-white px-3 py-2";

  return (
    <form action={action} className="space-y-4 rounded-lg border border-stone-300 bg-white p-4">
      <input type="hidden" name="post_id" value={draft.post_id} />

      <div className="rounded-md border border-stone-200 p-3">
        <p className="text-sm font-semibold text-stone-500">Approval path</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span className={`rounded-full px-3 py-1 ${tier === "store" ? "border border-amber-600 text-amber-800" : "bg-green-700 text-white"}`}>1 Store manager {tier === "store" ? "· you" : "✓"}</span>
          <span aria-hidden className="text-stone-400">→</span>
          {needsCorporate ? (
            <span className={`rounded-full px-3 py-1 ${tier === "corporate" ? "border border-amber-600 text-amber-800" : "border border-stone-300 text-stone-500"}`}>2 Corporate brand review{tier === "corporate" ? " · you" : " · next"}</span>
          ) : (
            <span className="rounded-full border border-stone-300 px-3 py-1 text-stone-500">Ready to publish (no corporate review needed)</span>
          )}
        </div>
        {needsCorporate && tier === "store" && (
          <p className="mt-2 text-xs text-stone-600">{accountType === "corporate" ? "Corporate controls this account (BR-04)." : "This post uses the Gus's name (BR-03)."}</p>
        )}
      </div>

      <p className="text-sm text-stone-600">Manager&apos;s request: &ldquo;{postText}&rdquo;</p>

      {drafts.length > 1 && (
        <div role="tablist" aria-label="Pick a version" className="grid grid-cols-2 gap-2">
          {drafts.map((d) => (
            <button type="button" key={d.variant} role="tab" aria-selected={d.variant === variant} onClick={() => pick(d.variant)}
              className={`rounded-md border py-2 text-sm font-semibold ${d.variant === variant ? "border-stone-900 bg-stone-900 text-white" : "border-stone-400 hover:bg-stone-100"}`}>
              Use version {d.variant}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <PostPreview platform={platform} draft={preview} media={media} />
        <div className="space-y-3">
          {tier === "store" ? (
            <>
              <label className="block text-sm font-semibold">Caption
                <textarea name="caption_text" rows={5} value={text.caption_text} onChange={(e) => setText({ ...text, caption_text: e.target.value })} className={field} />
              </label>
              {platform === "tiktok" && (
                <label className="block text-sm font-semibold">Hook
                  <input name="hook_text" value={text.hook_text} onChange={(e) => setText({ ...text, hook_text: e.target.value })} className={field} />
                </label>
              )}
              {platform === "youtube" && (
                <>
                  <label className="block text-sm font-semibold">Title<input name="yt_title" value={text.yt_title} onChange={(e) => setText({ ...text, yt_title: e.target.value })} className={field} /></label>
                  <label className="block text-sm font-semibold">Description<textarea name="yt_description" rows={4} value={text.yt_description} onChange={(e) => setText({ ...text, yt_description: e.target.value })} className={field} /></label>
                </>
              )}
              <label className="block text-sm font-semibold">Hashtags
                <input name="hashtags" value={text.hashtags} onChange={(e) => setText({ ...text, hashtags: e.target.value })} className={field} />
              </label>
              <label className="block text-sm font-semibold">Call to action
                <input name="cta_text" value={text.cta_text} onChange={(e) => setText({ ...text, cta_text: e.target.value })} className={field} />
              </label>
            </>
          ) : (
            <p className="rounded-md bg-stone-100 p-3 text-sm text-stone-700">The store manager approved this version. Check it against Gus&apos;s brand standards.</p>
          )}

          <div className="space-y-1 text-sm">
            <p className="font-semibold">Checks</p>
            {consents.length === 0 ? <p className="text-stone-600">No employee shown.</p> : consents.map((c) => (
              <p key={c.name} className={c.state === "on_file" ? "text-green-800" : "font-semibold text-red-700"}>
                {c.state === "on_file" ? "✓" : "✕"} {c.name}: consent {c.state === "on_file" ? "on file" : "missing (BR-06)"}
              </p>
            ))}
            {draft.rule_issues.length === 0 ? <p className="text-green-800">✓ Platform rules passed</p> : draft.rule_issues.map((i) => <p key={i} className="text-amber-800">! {i}</p>)}
            <p className="text-xs text-stone-500">Written by {AI_LABEL[draft.ai_service] ?? draft.ai_service}{draft.auto_revised ? ", fixed automatically" : ""}{draft.version_no > 1 ? ` · regenerated, round ${draft.version_no}` : ""}</p>
          </div>
        </div>
      </div>

      <label className="block text-sm font-semibold">Feedback for the AI, or reason for rejecting {tier === "store" ? "(needed for Regenerate and Reject)" : "(needed for Return and Reject)"}
        <input name="feedback" placeholder="e.g. mention pie of the week, make it shorter" className={field} />
      </label>

      {state.message && (
        <div role={state.ok ? "status" : "alert"} className={`rounded-md border px-4 py-3 text-sm font-semibold ${state.ok ? "border-green-700 bg-green-50 text-green-800" : "border-red-700 bg-red-50 text-red-700"}`}>
          {state.message}
          {state.issues && <ul className="mt-1 list-disc pl-5 font-normal">{state.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {tier === "store" ? (
          <>
            <button name="action" value={edited ? "edit" : "approve"} disabled={pending || consentMissing}
              className="rounded-md bg-green-700 px-4 py-3 font-semibold text-white disabled:opacity-50">{edited ? "✎ Save edits & approve" : `✓ Approve version ${variant}`}</button>
            <button name="action" value="edit" disabled={pending || !edited || consentMissing}
              className="rounded-md border border-stone-900 px-4 py-3 font-semibold disabled:opacity-40" title="Change the text above to enable">✎ Edit &amp; approve</button>
            <button name="action" value="regenerate" disabled={pending || regensLeft <= 0}
              className="rounded-md border border-stone-900 px-4 py-3 font-semibold disabled:opacity-40">↻ Regenerate ({regensLeft} left)</button>
            <button name="action" value="reject" disabled={pending} className="rounded-md border border-red-700 px-4 py-3 font-semibold text-red-700 disabled:opacity-50">✕ Reject</button>
          </>
        ) : (
          <>
            <button name="action" value="approve" disabled={pending} className="rounded-md bg-green-700 px-4 py-3 font-semibold text-white disabled:opacity-50">✓ Approve for brand</button>
            <button name="action" value="regenerate" disabled={pending || regensLeft <= 0} className="rounded-md border border-stone-900 px-4 py-3 font-semibold disabled:opacity-40">↻ Return for changes</button>
            <button name="action" value="reject" disabled={pending} className="rounded-md border border-red-700 px-4 py-3 font-semibold text-red-700 disabled:opacity-50">✕ Reject</button>
          </>
        )}
      </div>
      {consentMissing && tier === "store" && <p className="text-sm font-semibold text-red-700">Approve is turned off until consent is on file (BR-06).</p>}
      <p className="text-xs text-stone-500">Nothing is posted from this screen. Approved posts move to Publish.</p>
    </form>
  );
}
