"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { callWorkflow } from "@/lib/n8n";
import { storeTimeToUtc, STORE_TZ } from "@/lib/store-time";

export type PublishState = { ok?: boolean; message?: string; download?: string };

const publishSchema = z.object({
  post_id: z.coerce.number().int().positive(),
  publish_mode: z.enum(["now", "scheduled"]),
  date: z.string().optional(),
  time: z.string().optional(),
});

// Publish now / schedule (FR-PS-01, FR-PS-03) for the store Facebook page. n8n WF3 re-checks every approval
// before calling Facebook, so this action can't publish anything that skipped review (BR-01).
export async function publishPost(_prev: PublishState, formData: FormData): Promise<PublishState> {
  await requireRole("store_manager");
  const parsed = publishSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, message: "Something was missing from the form." };
  const v = parsed.data;
  let scheduledUtc: string | null = null;
  if (v.publish_mode === "scheduled") {
    if (!v.date || !v.time) return { ok: false, message: "Pick a date and a time." };
    scheduledUtc = storeTimeToUtc(v.date, v.time);
  }

  const supabase = await createClient();
  const { error } = await supabase.from("schedule").upsert(
    { post_id: v.post_id, publish_mode: v.publish_mode, scheduled_time: v.publish_mode === "scheduled" ? `${v.date}T${v.time}:00` : null, timezone: STORE_TZ },
    { onConflict: "post_id" });
  if (error) return { ok: false, message: `Couldn't save the schedule: ${error.message}` };

  const res = await callWorkflow("publish", { post_id: v.post_id, publish_mode: v.publish_mode, scheduled_time: scheduledUtc }, 60000);
  revalidatePath("/publish");
  revalidatePath("/");
  if (!res.ok) return { ok: false, message: `Not posted: ${res.reason}.` };
  return { ok: res.data.ok === true, message: String(res.data.result ?? "") };
}

// Corporate-controlled platforms (FR-PS-02, BR-04): WF3 records the export, then the browser downloads the package.
export async function exportPost(_prev: PublishState, formData: FormData): Promise<PublishState> {
  await requireRole("store_manager");
  const postId = Number(formData.get("post_id"));
  if (!Number.isInteger(postId)) return { ok: false, message: "Missing post." };
  const res = await callWorkflow("publish", { post_id: postId, publish_mode: "now", scheduled_time: null }, 30000);
  revalidatePath("/publish");
  if (!res.ok) return { ok: false, message: `Couldn't build the package: ${res.reason}.` };
  if (res.data.ok !== true) return { ok: false, message: String(res.data.result ?? "Not exported.") };
  return { ok: true, message: String(res.data.result ?? "Export package ready."), download: `/api/export/${postId}` };
}
