import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/lib/database.types";

type Supabase = Awaited<ReturnType<typeof createClient>>;
export type PlatformName = Tables<"platform">["name"];
export type Draft = Pick<Tables<"generated_post">,
  "post_id" | "variant" | "version_no" | "caption_text" | "hook_text" | "hashtags" | "yt_title" | "yt_description" |
  "cta_text" | "ai_service" | "uses_brand_assets" | "approval_status" | "rule_issues" | "media_path" | "created_at" | "auto_revised" | "regen_count">;
export type PlatformDrafts = { platform: PlatformName; accountType: string; drafts: Draft[] };
export type MediaLink = { url: string; kind: "image" | "video" };

export const PLATFORM_ORDER: PlatformName[] = ["facebook", "instagram", "tiktok", "youtube"];

// One submission with its newest AI drafts grouped by platform (A and B from the latest version only)
// and short-lived links to its private media, for the review and approval screens.
export async function loadSubmission(supabase: Supabase, contentId: number) {
  const { data: content } = await supabase
    .from("content")
    .select("content_id, content_category, post_text, menu_item, target_audience, target_platforms, status, generation_note, content_type, created_at, content_media(file_path, media_type)")
    .eq("content_id", contentId)
    .single();
  if (!content) return null;

  const { data: rows } = await supabase
    .from("generated_post")
    .select("post_id, variant, version_no, caption_text, hook_text, hashtags, yt_title, yt_description, cta_text, ai_service, uses_brand_assets, approval_status, rule_issues, media_path, created_at, auto_revised, regen_count, platform:platform_id(name, account_type)")
    .eq("content_id", contentId)
    .order("version_no", { ascending: false })
    .order("variant");

  const byPlatform = new Map<PlatformName, PlatformDrafts>();
  for (const r of (rows ?? []) as unknown as (Draft & { platform: { name: PlatformName; account_type: string } })[]) {
    const group = byPlatform.get(r.platform.name) ?? { platform: r.platform.name, accountType: r.platform.account_type, drafts: [] };
    const newest = group.drafts[0]?.version_no ?? r.version_no;
    if (r.version_no === newest && !group.drafts.some((d) => d.variant === r.variant)) group.drafts.push({ ...r });
    byPlatform.set(r.platform.name, group);
  }
  const platforms = PLATFORM_ORDER.map((p) => byPlatform.get(p)).filter((g): g is PlatformDrafts => !!g);

  const media: MediaLink[] = [];
  for (const m of content.content_media) {
    const { data } = await supabase.storage.from("media").createSignedUrl(m.file_path, 60 * 60);
    if (data?.signedUrl) media.push({ url: data.signedUrl, kind: m.media_type === "mp4" || m.media_type === "mov" ? "video" : "image" });
  }
  return { content, platforms, media };
}
