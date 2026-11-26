"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { callWorkflow } from "@/lib/n8n";
import { validateDraft } from "@/lib/rules";

export type DecisionState = { ok?: boolean; message?: string; issues?: string[] };

const decisionSchema = z.object({
  post_id: z.coerce.number().int().positive(),
  action: z.enum(["approve", "edit", "regenerate", "reject"]),
  feedback: z.string().trim().max(500).optional().transform((v) => v || undefined),
  caption_text: z.string().trim().max(2200).optional(),
  hashtags: z.string().trim().max(500).optional(),
  hook_text: z.string().trim().max(100).optional(),
  yt_title: z.string().trim().max(100).optional(),
  yt_description: z.string().trim().optional(),
  cta_text: z.string().trim().max(150).optional(),
});

// Records one person's decision on one post, then lets n8n WF2 apply it (specs 6.1, 6.2, 3.4).
// RLS makes each role write only its own tier (BR-02, BR-03); WF2 re-reads the decision from the database.
export async function decidePost(_prev: DecisionState, formData: FormData): Promise<DecisionState> {
  const user = await getCurrentUser();
  const tier = user.user_role === "store_manager" ? "store" : user.user_role === "corporate_reviewer" ? "corporate" : null;
  if (!tier) return { ok: false, message: "Only the store manager or a corporate reviewer can make approval decisions." };

  const parsed = decisionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const v = parsed.data;
  if ((v.action === "regenerate" || v.action === "reject") && !v.feedback)
    return { ok: false, message: v.action === "regenerate" ? "Tell the AI what to change before regenerating." : "Add a short reason for rejecting." };
  if (tier === "corporate" && v.action === "edit") return { ok: false, message: "Corporate reviewers approve, return, or reject." };

  const supabase = await createClient();
  const { data: post } = await supabase
    .from("generated_post")
    .select("post_id, content_id, approval_status, platform:platform_id(name, char_limit, hashtag_min, hashtag_max)")
    .eq("post_id", v.post_id)
    .single();
  if (!post) return { ok: false, message: "That post wasn't found." };
  if (post.approval_status !== (tier === "store" ? "pending_store" : "pending_corporate"))
    return { ok: false, message: "This post was already decided. Refresh to see the latest queue." };

  // BR-06 checked up front so nothing is recorded for an approval that can't go through.
  if (tier === "store" && (v.action === "approve" || v.action === "edit")) {
    const { data: consents } = await supabase.from("consent_record").select("consent_state").eq("content_id", post.content_id);
    if (consents?.some((c) => c.consent_state !== "on_file"))
      return { ok: false, message: "An employee in this post has no signed consent on file, so it can't be approved (BR-06). Reject it or regenerate without them." };
  }

  // Edit: the new wording must pass the same platform rules as AI drafts (spec 6.1 R3/R4).
  if (v.action === "edit") {
    if (!v.caption_text) return { ok: false, message: "The caption can't be empty." };
    const platform = post.platform as unknown as { name: string; char_limit: number; hashtag_min: number; hashtag_max: number };
    const { data: brandRules } = await supabase.from("brand_guideline").select("rule_type, rule_text");
    const hashtags = (v.hashtags ?? "").split(/\s+/).filter(Boolean);
    const issues = validateDraft(platform.name, {
      caption: v.caption_text, hook: v.hook_text || null, hashtags, yt_title: v.yt_title || null,
      yt_description: v.yt_description || null, cta: v.cta_text ?? "",
    }, platform, brandRules ?? [], []);
    if (issues.length) return { ok: false, message: "Your edits break a platform rule:", issues };
    const { error } = await supabase.from("generated_post").update({
      caption_text: v.caption_text, hashtags: hashtags.join(" ") || null, hook_text: v.hook_text || null,
      yt_title: v.yt_title || null, yt_description: v.yt_description || null, cta_text: v.cta_text ?? "",
    }).eq("post_id", v.post_id);
    if (error) return { ok: false, message: `Couldn't save your edits: ${error.message}` };
  }

  const { error: recErr } = await supabase.from("approval_record").insert({
    post_id: v.post_id, approver_id: user.user_id, approval_tier: tier, approval_action: v.action, reviewer_feedback: v.feedback ?? null,
  });
  if (recErr) return { ok: false, message: `Couldn't record your decision: ${recErr.message}` };

  const routed = await callWorkflow("route-approval", { post_id: v.post_id });
  revalidatePath("/approvals");
  revalidatePath(`/posts/${post.content_id}`);
  if (!routed.ok) return { ok: false, message: `Your decision was saved, but ${routed.reason}. Start n8n and press the button again.` };
  if (routed.data.ok !== true) return { ok: false, message: String(routed.data.result ?? "That decision couldn't be applied.") };
  // Success: this item leaves the queue, so show the result as a banner on the refreshed page.
  redirect(`/approvals?done=${encodeURIComponent(String(routed.data.result ?? "Done."))}`);
}
