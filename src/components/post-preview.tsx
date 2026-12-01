import type { Draft, MediaLink, PlatformName } from "@/lib/posts";

// Approximates how each platform shows a post (FR-DR-02), so the manager reviews what customers will see.
// Shared by the AI Posts review screen and the Approval screen.
export function PostPreview({ platform, draft, media }: { platform: PlatformName; draft: Draft; media?: MediaLink }) {
  const tags = draft.hashtags ? <span className="text-blue-700">{draft.hashtags}</span> : null;
  const visual = media ? (
    media.kind === "video" ? (
      <video src={media.url} controls playsInline className="h-full w-full bg-black object-cover" />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from private storage
      <img src={media.url} alt="Uploaded media" className="h-full w-full object-cover" />
    )
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-stone-100 text-sm text-stone-500">Text-only post</div>
  );
  // Media gets the platform's real shape; a text-only post gets a slim strip instead of an empty box.
  const frame = (aspect: string) => (media ? `${aspect} w-full` : "h-12 w-full");
  const ctaInCaption = draft.caption_text.toLowerCase().includes(draft.cta_text.toLowerCase().replace(/[.!]+$/, ""));

  if (platform === "facebook")
    return (
      <article className="overflow-hidden rounded-lg border border-stone-300 bg-white text-[15px]">
        <header className="flex items-center gap-2 px-3 py-2">
          <div className="h-9 w-9 rounded-full bg-amber-700" aria-hidden />
          <div><p className="font-semibold leading-tight">Gus&apos;s Kennesaw</p><p className="text-xs text-stone-500">Just now · Public</p></div>
        </header>
        <p className="whitespace-pre-wrap px-3 pb-2">{draft.caption_text} {tags}</p>
        {!ctaInCaption && <p className="px-3 pb-2 text-sm font-semibold text-stone-700">{draft.cta_text}</p>}
        <div className={frame("aspect-[1.91/1]")}>{visual}</div>
        <footer className="flex justify-around border-t border-stone-200 py-2 text-sm text-stone-500"><span>Like</span><span>Comment</span><span>Share</span></footer>
      </article>
    );

  if (platform === "instagram")
    return (
      <article className="overflow-hidden rounded-lg border border-stone-300 bg-white text-sm">
        <header className="flex items-center gap-2 px-3 py-2">
          <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-amber-500 to-pink-600" aria-hidden />
          <p className="font-semibold">gus.kennesaw</p>
        </header>
        <div className={frame("aspect-square")}>{visual}</div>
        <p className="px-3 pt-2 font-semibold">♡ 💬 ↗</p>
        <p className="whitespace-pre-wrap px-3 py-2"><span className="font-semibold">gus.kennesaw</span> {draft.caption_text}</p>
        <p className="px-3 pb-3">{tags}</p>
      </article>
    );

  if (platform === "tiktok")
    return (
      // Explicit width: inside a flex column, mx-auto alone shrinks this box to its (all absolute) content, i.e. zero.
      <article className="relative mx-auto aspect-[9/16] w-full max-w-[292px] overflow-hidden rounded-lg bg-black text-white">
        <div className="absolute inset-0 opacity-90">{visual}</div>
        <div className="absolute inset-x-0 bottom-0 space-y-1 bg-gradient-to-t from-black/90 to-transparent p-3 text-sm">
          {draft.hook_text && <p className="text-base font-bold">{draft.hook_text}</p>}
          <p className="font-semibold">@gus.kennesaw</p>
          <p className="whitespace-pre-wrap">{draft.caption_text}</p>
          <p className="text-blue-200">{draft.hashtags}</p>
        </div>
      </article>
    );

  return (
    <article className="overflow-hidden rounded-lg border border-stone-300 bg-white text-sm">
      <div className={frame("aspect-video")}>{visual}</div>
      <div className="space-y-1 p-3">
        <p className="text-base font-semibold leading-snug">{draft.yt_title ?? draft.caption_text}</p>
        <p className="text-xs text-stone-500">Gus&apos;s Kennesaw · Shorts</p>
        <p className="whitespace-pre-wrap text-stone-700">{draft.yt_description}</p>
        {tags && <p className="text-xs">Keywords: {tags}</p>}
      </div>
    </article>
  );
}
