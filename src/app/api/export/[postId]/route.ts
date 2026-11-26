import { NextResponse } from "next/server";
import { zipSync, strToU8 } from "fflate";
import { createClient } from "@/lib/supabase/server";

// Export package for a corporate-controlled platform (FR-PS-02): the approved media plus everything corporate
// needs to post it, as a .zip. Read-only; recording the export happens in WF3 first.
export async function GET(_req: Request, ctx: RouteContext<"/api/export/[postId]">) {
  const postId = Number((await ctx.params).postId);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const { data: post } = await supabase
    .from("generated_post")
    .select("post_id, approval_status, caption_text, hook_text, hashtags, yt_title, yt_description, cta_text, media_path, ai_service, platform:platform_id(name), content:content_id(post_text)")
    .eq("post_id", postId)
    .single();
  if (!post) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!["approved", "exported"].includes(post.approval_status)) return NextResponse.json({ error: "Only approved posts can be exported." }, { status: 409 });
  const platform = (post.platform as unknown as { name: string }).name;

  const { data: pub } = await supabase.from("publication").select("published_at").eq("post_id", postId).eq("publish_method", "export").order("publication_id", { ascending: false }).limit(1);
  const best = { instagram: "12:00 PM", tiktok: "7:00 PM", youtube: "6:00 PM" }[platform] ?? "12:00 PM";
  const lines = [
    `Gus's Kennesaw · ${platform.toUpperCase()} post (approved by the store manager and corporate)`,
    "",
    post.hook_text ? `HOOK:\n${post.hook_text}\n` : null,
    post.yt_title ? `TITLE:\n${post.yt_title}\n` : null,
    `CAPTION:\n${post.caption_text}\n`,
    post.yt_description ? `DESCRIPTION:\n${post.yt_description}\n` : null,
    post.hashtags ? `HASHTAGS:\n${post.hashtags}\n` : null,
    `CALL TO ACTION:\n${post.cta_text}\n`,
    `RECOMMENDED TIME: ${best} Eastern on the next posting day`,
    `EXPORTED: ${pub?.[0]?.published_at ?? new Date().toISOString()}`,
  ].filter(Boolean).join("\n");

  const files: Record<string, Uint8Array> = {
    "post.txt": strToU8(lines),
    "post.json": strToU8(JSON.stringify({ ...post, platform }, null, 2)),
  };
  if (post.media_path) {
    const { data: blob } = await supabase.storage.from("media").download(post.media_path);
    if (blob) files[`media.${post.media_path.split(".").pop()}`] = new Uint8Array(await blob.arrayBuffer());
  }
  const zip = zipSync(files);
  return new NextResponse(Buffer.from(zip), {
    headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="gus-kennesaw-${platform}-post-${postId}.zip"` },
  });
}
