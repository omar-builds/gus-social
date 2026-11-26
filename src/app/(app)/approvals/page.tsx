import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIES } from "@/lib/content-options";
import type { Draft, MediaLink, PlatformName } from "@/lib/posts";
import { ApprovalPanel } from "./approval-panel";

const categoryLabel = Object.fromEntries(CATEGORIES);
const PLATFORM_LABEL: Record<PlatformName, string> = { facebook: "Facebook", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

type Row = Draft & {
  content_id: number; platform_id: number;
  platform: { name: PlatformName; account_type: string };
  content: { content_id: number; post_text: string; content_category: string; content_media: { file_path: string; media_type: string }[]; consent_record: { consent_state: string; employee: { full_name: string } | null }[] };
};

// Approval screen (§10, §12, M3A wireframe 4.4). Store managers see posts waiting on the store tier;
// corporate reviewers see posts waiting on the corporate tier. One queue item = one platform's A/B pair.
export default async function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  const user = await getCurrentUser();
  if (user.user_role === "system_admin") redirect("/");
  const tier = user.user_role === "store_manager" ? "store" : "corporate";
  const params = await searchParams;
  const supabase = await createClient();

  const { data } = await supabase
    .from("generated_post")
    .select("post_id, content_id, platform_id, variant, version_no, caption_text, hook_text, hashtags, yt_title, yt_description, cta_text, ai_service, uses_brand_assets, approval_status, rule_issues, media_path, created_at, auto_revised, regen_count, platform:platform_id(name, account_type), content:content_id(content_id, post_text, content_category, content_media(file_path, media_type), consent_record(consent_state, employee:employee_id(full_name)))")
    .eq("approval_status", tier === "store" ? "pending_store" : "pending_corporate")
    .order("created_at", { ascending: true })
    .order("variant");
  const rows = (data ?? []) as unknown as Row[];

  // Group A and B of the same platform/version into one queue item.
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = `${r.content_id}-${r.platform_id}-${r.version_no}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const queue = [...groups.entries()];
  const contentFilter = params.content ? Number(params.content) : null;
  const selectedKey = (typeof params.item === "string" && groups.has(params.item) ? params.item : null)
    ?? queue.find(([, g]) => contentFilter === null || g[0].content_id === contentFilter)?.[0] ?? queue[0]?.[0];
  const selected = selectedKey ? groups.get(selectedKey)! : null;

  let media: MediaLink | undefined;
  if (selected) {
    const m = selected[0].content.content_media[0];
    if (m) {
      const { data: signed } = await supabase.storage.from("media").createSignedUrl(m.file_path, 3600);
      if (signed?.signedUrl) media = { url: signed.signedUrl, kind: m.media_type === "mp4" || m.media_type === "mov" ? "video" : "image" };
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Approvals</h1>
      {typeof params.done === "string" && (
        <p role="status" className="rounded-md border border-green-700 bg-green-50 px-4 py-3 font-semibold text-green-800">{params.done}</p>
      )}
      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="rounded-lg border border-stone-300 bg-white p-3">
          <h2 className="px-1 pb-2 font-semibold">Waiting for you ({queue.length})</h2>
          {queue.length === 0 && <p className="px-1 py-4 text-sm text-stone-500">Nothing to review right now.</p>}
          <ul className="space-y-2">
            {queue.map(([key, g]) => (
              <li key={key}>
                <Link href={`/approvals?item=${key}`}
                  className={`block rounded-md border px-3 py-2 ${key === selectedKey ? "border-stone-900 bg-stone-100" : "border-stone-200 hover:bg-stone-50"}`}>
                  <p className="text-sm font-semibold">{PLATFORM_LABEL[g[0].platform.name]}{g[0].version_no > 1 ? ` · round ${g[0].version_no}` : ""}</p>
                  <p className="truncate text-sm text-stone-600">{g[0].content.post_text}</p>
                  <p className="text-xs text-stone-500">{categoryLabel[g[0].content.content_category]}{g.some((d) => d.rule_issues.length) ? " · needs a fix" : ""}</p>
                </Link>
              </li>
            ))}
          </ul>
          {tier === "corporate" && <p className="mt-3 px-1 text-xs text-stone-500">Only posts that use the Gus&apos;s brand or a corporate account reach you (BR-03, BR-04).</p>}
        </aside>

        {selected ? (
          <ApprovalPanel
            key={selectedKey}
            tier={tier}
            platform={selected[0].platform.name}
            accountType={selected[0].platform.account_type}
            drafts={selected}
            media={media}
            postText={selected[0].content.post_text}
            consents={selected[0].content.consent_record.map((c) => ({ state: c.consent_state, name: c.employee?.full_name ?? "Employee" }))}
          />
        ) : (
          <div className="rounded-lg border border-stone-300 bg-white p-8 text-stone-500">All caught up.</div>
        )}
      </div>
    </div>
  );
}
