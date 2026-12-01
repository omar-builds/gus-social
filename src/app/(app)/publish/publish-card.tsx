"use client";
import { useActionState, useEffect, useState } from "react";
import { exportPost, publishPost, type PublishState } from "./actions";

type Props = { postId: number; platform: string; label: string; direct: boolean; caption: string; request: string; thumb?: { url: string; video: boolean }; today: string };

export function PublishCard({ postId, label, direct, caption, request, thumb, today }: Props) {
  const [pubState, pubAction, pubPending] = useActionState<PublishState, FormData>(publishPost, {});
  const [expState, expAction, expPending] = useActionState<PublishState, FormData>(exportPost, {});
  const [mode, setMode] = useState<"now" | "scheduled">("scheduled");
  const state = direct ? pubState : expState;

  // Start the package download once WF3 has recorded the export.
  useEffect(() => { if (expState.ok && expState.download) window.location.assign(expState.download); }, [expState]);

  return (
    <article className="rounded-lg border border-stone-300 bg-white p-4">
      <div className="flex gap-4">
        {thumb?.video ? (
          <video src={`${thumb.url}#t=0.5`} muted playsInline preload="metadata" aria-label="Video" className="h-20 w-24 shrink-0 rounded bg-black object-cover" />
        ) : thumb ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
          <img src={thumb.url} alt="" className="h-20 w-24 shrink-0 rounded object-cover" />
        ) : (
          <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded bg-stone-100 text-xs text-stone-500">Text post</div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">{label}</p>
            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${direct ? "border-green-700 text-green-800" : "border-blue-700 text-blue-800"}`}>{direct ? "Store page · posts directly" : "Corporate posts this account"}</span>
          </div>
          <p className="mt-1 line-clamp-2 text-sm">{caption}</p>
          <p className="mt-1 truncate text-xs text-stone-500">From: &ldquo;{request}&rdquo;</p>
        </div>
      </div>

      {direct ? (
        <form action={pubAction} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="post_id" value={postId} />
          <input type="hidden" name="publish_mode" value={mode} />
          <div role="radiogroup" aria-label="When" className="flex rounded-full border border-stone-400 p-0.5 text-sm font-semibold">
            {(["scheduled", "now"] as const).map((m) => (
              <button type="button" key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
                className={`rounded-full px-4 py-1.5 ${mode === m ? "bg-stone-900 text-white" : ""}`}>{m === "now" ? "Publish now" : "Schedule"}</button>
            ))}
          </div>
          {mode === "scheduled" && (
            <>
              <label className="text-xs text-stone-600">Date<input type="date" name="date" min={today} defaultValue={today} className="mt-1 block rounded-md border border-stone-400 px-2 py-1.5" /></label>
              <label className="text-xs text-stone-600">Time<input type="time" name="time" defaultValue="17:00" className="mt-1 block rounded-md border border-stone-400 px-2 py-1.5" /></label>
            </>
          )}
          <button disabled={pubPending} className="ml-auto rounded-md bg-stone-900 px-5 py-2 font-semibold text-white disabled:opacity-60">
            {pubPending ? "Working…" : mode === "now" ? "Post to Facebook" : "Confirm schedule"}
          </button>
        </form>
      ) : (
        <form action={expAction} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="hidden" name="post_id" value={postId} />
          <p className="text-xs text-stone-600">Corporate controls this account, so we hand them a ready-to-post package (BR-04).</p>
          <button disabled={expPending} className="ml-auto rounded-md bg-stone-900 px-5 py-2 font-semibold text-white disabled:opacity-60">{expPending ? "Packaging…" : "Download package"}</button>
        </form>
      )}

      {state.message && (
        <p role={state.ok ? "status" : "alert"} className={`mt-3 rounded-md border px-3 py-2 text-sm font-semibold ${state.ok ? "border-green-700 bg-green-50 text-green-800" : "border-red-700 bg-red-50 text-red-700"}`}>{state.message}</p>
      )}
    </article>
  );
}
