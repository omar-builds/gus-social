import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadSubmission } from "@/lib/posts";
import { CATEGORIES } from "@/lib/content-options";
import { AutoRefresh } from "@/components/auto-refresh";
import { PlatformCard } from "./platform-card";

const STEPS = ["Create", "Review AI posts", "Approve", "Publish"];
const categoryLabel = Object.fromEntries(CATEGORIES);

// AI-Generated Content screen (§12, M3A wireframe 4.3): one preview card per platform with A/B versions.
export default async function ReviewPage({ params }: PageProps<"/posts/[id]">) {
  const user = await getCurrentUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const supabase = await createClient();
  const data = await loadSubmission(supabase, id);
  if (!data) notFound();
  const { content, platforms, media } = data;
  const writing = content.status === "submitted" || content.status === "generating";
  const firstMedia = media[0];

  return (
    <div className="space-y-5">
      <AutoRefresh active={writing} />
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Review AI posts</h1>
        <ol className="flex flex-wrap gap-2 text-sm font-semibold">
          {STEPS.map((s, i) => (
            <li key={s} className={`rounded-full border px-4 py-1 ${i === 1 ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 text-stone-500"}`}>{i + 1} {s}</li>
          ))}
        </ol>
      </div>

      <div className="rounded-lg border border-stone-300 bg-white p-4">
        <p className="text-sm text-stone-500">{categoryLabel[content.content_category]}{content.menu_item ? ` · ${content.menu_item}` : ""}</p>
        <p className="mt-1 font-semibold">&ldquo;{content.post_text}&rdquo;</p>
      </div>

      {writing && (
        <p role="status" className="flex items-center gap-3 rounded-md border border-stone-300 bg-white px-4 py-4 font-semibold">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-stone-300 border-t-stone-900" aria-hidden />
          The AI is writing a version for each platform. This page updates on its own, usually in under a minute.
        </p>
      )}
      {content.generation_note && (
        <p role="note" className="rounded-md border border-amber-600 bg-amber-50 px-4 py-3 font-semibold text-amber-900">{content.generation_note}</p>
      )}
      {!writing && platforms.length === 0 && (
        <p className="rounded-md border border-stone-300 bg-white px-4 py-6 text-stone-600">No AI drafts for this post yet.</p>
      )}

      {platforms.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {platforms.map((p) => <PlatformCard key={p.platform} {...p} media={firstMedia} />)}
        </div>
      )}

      {!writing && platforms.length > 0 && user.user_role === "store_manager" && (
        <div className="flex flex-wrap justify-between gap-3">
          <Link href="/" className="rounded-md border border-stone-900 bg-white px-5 py-3 font-semibold">← Back to Home</Link>
          <span className="rounded-md bg-stone-300 px-6 py-3 font-semibold text-stone-600" title="The Approval screen is the next build step">Send to approval → (Step 1.4)</span>
        </div>
      )}
    </div>
  );
}
