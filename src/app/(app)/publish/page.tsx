import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { daysAgoIso, formatStoreTime, todayInStore } from "@/lib/store-time";
import { PublishCard } from "./publish-card";

const LABEL: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };
const STATUS: Record<string, string> = { published: "Posted", scheduled: "Scheduled", exported: "Sent to corporate", failed: "Failed" };

type Ready = { post_id: number; caption_text: string; hashtags: string | null; media_path: string | null;
  platform: { name: string; direct_publish: boolean }; content: { post_text: string } };
type Pub = { publication_id: number; post_id: number; publish_method: string; publish_status: string; platform_post_id: string | null;
  published_at: string | null; error_message: string | null; post: { caption_text: string; platform: { name: string } } };

// Publishing and Scheduling screen (§11, §12, M3A wireframe 4.5).
export default async function PublishPage() {
  const user = await getCurrentUser();
  if (user.user_role !== "store_manager") redirect("/");
  const supabase = await createClient();

  const { data: ready } = await supabase
    .from("generated_post")
    .select("post_id, caption_text, hashtags, media_path, platform:platform_id(name, direct_publish), content:content_id(post_text)")
    .eq("approval_status", "approved")
    .order("created_at");
  const since = daysAgoIso(14);
  const { data: pubs } = await supabase
    .from("publication")
    .select("publication_id, post_id, publish_method, publish_status, platform_post_id, published_at, error_message, post:post_id(caption_text, platform:platform_id(name))")
    .or(`published_at.gte.${since},published_at.is.null`)
    .order("publication_id", { ascending: false })
    .limit(20);

  const readyList = (ready ?? []) as unknown as Ready[];
  const pubList = (pubs ?? []) as unknown as Pub[];
  // Signed preview link per card; videos get a first-frame preview instead of the "Text post" placeholder.
  const thumbs = new Map<number, { url: string; video: boolean }>();
  for (const r of readyList) {
    if (!r.media_path) continue;
    const { data } = await supabase.storage.from("media").createSignedUrl(r.media_path, 3600);
    if (data?.signedUrl) thumbs.set(r.post_id, { url: data.signedUrl, video: /\.(mp4|mov)$/i.test(r.media_path) });
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Publish &amp; schedule</h1>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="space-y-3">
          <h2 className="font-semibold">Approved and ready ({readyList.length})</h2>
          {readyList.length === 0 && <p className="rounded-lg border border-stone-300 bg-white p-6 text-stone-500">Nothing approved is waiting. Approved posts show up here.</p>}
          {readyList.map((r) => (
            <PublishCard key={r.post_id} postId={r.post_id} platform={r.platform.name} label={LABEL[r.platform.name]} direct={r.platform.direct_publish}
              caption={r.caption_text} request={r.content.post_text} thumb={thumbs.get(r.post_id)} today={todayInStore()} />
          ))}
          <p className="text-xs text-stone-500">Times are store time (Eastern). Facebook allows scheduling 10 minutes to 30 days ahead.</p>
        </section>

        <aside className="space-y-3">
          <h2 className="font-semibold">Recent activity</h2>
          <ul className="space-y-2">
            {pubList.length === 0 && <li className="rounded-lg border border-stone-300 bg-white p-4 text-sm text-stone-500">Nothing published yet.</li>}
            {pubList.map((p) => (
              <li key={p.publication_id} className="rounded-lg border border-stone-300 bg-white p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{LABEL[p.post.platform.name]}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${p.publish_status === "failed" ? "border-red-700 text-red-700" : p.publish_status === "exported" ? "border-blue-700 text-blue-800" : "border-green-700 text-green-800"}`}>{STATUS[p.publish_status]}</span>
                </div>
                <p className="mt-1 truncate text-stone-600">{p.post.caption_text}</p>
                <p className="mt-1 text-xs text-stone-500">
                  {p.published_at ? formatStoreTime(p.published_at) : ""}
                  {p.platform_post_id && <> · <a className="font-semibold text-blue-700 underline" href={`https://www.facebook.com/${p.platform_post_id}`} target="_blank" rel="noreferrer">View on Facebook</a></>}
                  {p.publish_status === "published" && <> · <a className="font-semibold text-blue-700 underline" href={`/ads?pub=${p.publication_id}`}>Boost</a></>}
                  {p.publish_method === "export" &&<> · <a className="font-semibold text-blue-700 underline" href={`/api/export/${p.post_id}`}>Download again</a></>}
                </p>
                {p.error_message && <p className="mt-1 text-xs text-red-700">{p.error_message}</p>}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
