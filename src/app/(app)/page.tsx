import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIES } from "@/lib/content-options";

// Temporary Home: a list of recent submissions. The full dashboard (status counts, posting goal, ads) is Step 1.8.
const categoryLabel = Object.fromEntries(CATEGORIES);
const STATUS_LABEL = { draft: "Draft", submitted: "Submitted", generating: "AI writing…", in_review: "Ready for review", closed: "Closed" } as const;

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const supabase = await createClient();
  const { data: recent } = await supabase
    .from("content")
    .select("content_id, content_category, post_text, status, target_platforms, generation_note, created_at, content_media(media_id), generated_post(post_id)")
    .order("created_at", { ascending: false })
    .limit(10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Welcome, {user.full_name}</h1>
        {user.user_role === "store_manager" && (
          <Link href="/create" className="rounded-md bg-stone-900 px-5 py-3 font-semibold text-white">+ Create Content</Link>
        )}
      </div>
      {(params.submitted || params.saved) && (
        <p role="status" className="rounded-md border border-green-700 bg-green-50 px-4 py-3 font-semibold text-green-800">
          {params.submitted ? "Post submitted. The AI is writing a version for each platform; this usually takes under a minute." : "Draft saved."}
        </p>
      )}
      {params.offline && (
        <p role="alert" className="rounded-md border border-amber-700 bg-amber-50 px-4 py-3 font-semibold text-amber-900">
          Your post is saved as a draft, but the AI service isn&apos;t running right now. Start n8n and try again.
        </p>
      )}
      <section className="rounded-lg border border-stone-300 bg-white">
        <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">Recent posts</h2>
        {recent?.length ? (
          <ul className="divide-y divide-stone-100">
            {recent.map((c) => (
              <li key={c.content_id}>
                <Link href={`/posts/${c.content_id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-stone-50">
                <span className="w-36 text-sm text-stone-500">{categoryLabel[c.content_category]}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{c.post_text}</span>
                <span className="text-xs text-stone-500">{c.target_platforms.join(", ") || "no platforms yet"} · {c.content_media.length} file(s) · {c.generated_post.length} AI draft(s)</span>
                <span className="rounded-full border border-stone-400 px-2 py-0.5 text-xs font-semibold">{STATUS_LABEL[c.status]}</span>
                {c.generation_note && <p className="w-full text-xs text-amber-800">{c.generation_note}</p>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-6 text-stone-500">No posts yet.</p>
        )}
      </section>
    </div>
  );
}
