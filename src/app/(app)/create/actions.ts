"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { contentSubmissionSchema, toFieldErrors, type FieldErrors } from "@/lib/content-schema";
import { triggerWorkflow } from "@/lib/n8n";

export type CreateState = { errors?: FieldErrors };

// Saves a submission from Create Content. The browser already uploaded the files straight to Storage
// (Server Actions cap request bodies at 1 MB); here we re-validate everything and record it.
export async function createContent(_prev: CreateState, formData: FormData): Promise<CreateState> {
  const user = await requireRole("store_manager"); // BR-11
  let raw: unknown;
  try { raw = JSON.parse(String(formData.get("payload") ?? "")); }
  catch { return { errors: { form: "The form didn't send correctly. Please try again." } }; }
  const parsed = contentSubmissionSchema.safeParse(raw);
  if (!parsed.success) return { errors: toFieldErrors(parsed.error) };
  const v = parsed.data;

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const folder = `uploads/${claims?.claims?.sub}`;

  // Each file must be in this user's own upload folder and actually exist in Storage.
  for (const m of v.media) {
    const name = m.path.slice(folder.length + 1);
    if (!m.path.startsWith(`${folder}/`) || name.includes("/")) return { errors: { media: "One of the files isn't yours to attach." } };
    const { data: found } = await supabase.storage.from("media").list(folder, { search: name });
    if (!found?.some((f) => f.name === name)) return { errors: { media: "A file didn't finish uploading. Please re-add it." } };
  }

  // A promotion becomes a Campaign that this content belongs to (ERD: Campaign 0..1 to many Content).
  let campaign_id: number | null = null;
  if (v.promo_name && v.promo_start) {
    const { data, error } = await supabase.from("campaign").insert({
      name: v.promo_name, campaign_type: "promotion", start_date: v.promo_start,
      end_date: v.promo_end ?? null, offer_terms: v.offer_terms ?? null, created_by: user.user_id,
    }).select("campaign_id").single();
    if (error) return { errors: { form: `Couldn't save the promotion: ${error.message}` } };
    campaign_id = data.campaign_id;
  }

  const hasVideo = v.media.some((m) => m.media_type === "mp4" || m.media_type === "mov");
  const { data: content, error } = await supabase.from("content").insert({
    campaign_id,
    submitted_by: user.user_id,
    content_category: v.content_category,
    content_type: hasVideo ? "video" : v.media.length ? "image" : "text",
    post_text: v.post_text,
    menu_item: v.menu_item ?? null,
    target_audience: v.target_audience,
    target_platforms: v.target_platforms,
    event_name: v.event_name ?? null,
    event_start: v.event_date ? `${v.event_date}T${v.event_time ?? "00:00"}:00` : null,
    status: v.intent === "generate" ? "submitted" : "draft",
  }).select("content_id").single();
  if (error) return { errors: { form: `Couldn't save the post: ${error.message}` } };

  if (v.media.length) {
    const { error: mErr } = await supabase.from("content_media").insert(
      v.media.map((m) => ({ content_id: content.content_id, file_path: m.path, media_type: m.media_type, size_mb: Math.max(0.1, Math.round(m.size_mb * 10) / 10) })));
    if (mErr) return { errors: { form: `Saved the post, but not its files: ${mErr.message}` } };
  }

  // BR-06 / FR-UM-05: record whether the shown employee has signed consent.
  if (v.employee_shown && v.employee_id) {
    // Store time, not UTC, so an evening submission isn't dated tomorrow.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
    const { error: cErr } = await supabase.from("consent_record").insert({
      employee_id: v.employee_id, content_id: content.content_id,
      consent_state: v.consent_on_file ? "on_file" : "missing", consent_date: v.consent_on_file ? today : null,
    });
    if (cErr) return { errors: { form: `Saved the post, but not the consent record: ${cErr.message}` } };
  }

  // Hand off to the n8n Generate workflow (WF1). If it can't be reached, keep the post as a draft and say why.
  if (v.intent === "generate") {
    const started = await triggerWorkflow("generate", { content_id: content.content_id });
    if (!started.ok) {
      await supabase.from("content").update({ status: "draft", generation_note: `Couldn't start the AI: ${started.reason}. Your post is saved as a draft.` })
        .eq("content_id", content.content_id);
      revalidatePath("/");
      redirect(`/?offline=${content.content_id}`);
    }
  }
  revalidatePath("/");
  // After Generate, go straight to the review screen; it shows progress and fills in as drafts arrive.
  redirect(v.intent === "generate" ? `/posts/${content.content_id}` : `/?saved=${content.content_id}`);
}
