import { z } from "zod";
import { AUDIENCES, CATEGORIES, LIMITS, MENU_ITEMS, PLATFORMS } from "./content-options";

const ids = <T extends readonly (readonly [string, string])[]>(list: T) =>
  list.map(([id]) => id) as unknown as [T[number][0], ...T[number][0][]];
const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);

export const mediaSchema = z.object({
  path: z.string().min(1),
  media_type: z.enum(["jpeg", "png", "mp4", "mov"]),
  size_mb: z.number().positive(),
});

// One submission from Create Content (FR-CD-01..10). Shared by the form and the Server Action,
// so the browser and server enforce the same rules; the server's check is the one that counts.
export const contentSubmissionSchema = z
  .object({
    intent: z.enum(["draft", "generate"]),
    content_category: z.enum(ids(CATEGORIES), { error: "Pick what kind of post this is." }),
    post_text: z.string().trim().min(1, "Write a few words about the post.").max(LIMITS.textMax, `Keep it under ${LIMITS.textMax} characters.`),
    menu_item: z.enum(MENU_ITEMS).optional(),
    target_audience: z.enum(ids(AUDIENCES), { error: "Pick who this post is for." }),
    target_platforms: z.array(z.enum(PLATFORMS.map((p) => p.id) as [string, ...string[]])).default([]),
    promo_name: optionalText(80),
    promo_start: optionalText(10),
    promo_end: optionalText(10),
    offer_terms: optionalText(200),
    event_name: optionalText(80),
    event_date: optionalText(10),
    event_time: optionalText(5),
    employee_shown: z.boolean().default(false),
    employee_id: z.coerce.number().int().positive().optional(),
    consent_on_file: z.boolean().default(false),
    media: z.array(mediaSchema).default([]),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (v.intent === "generate" && v.target_platforms.length === 0) issue("target_platforms", "Pick at least one platform before generating.");
    const images = v.media.filter((m) => m.media_type === "jpeg" || m.media_type === "png");
    const videos = v.media.filter((m) => m.media_type === "mp4" || m.media_type === "mov");
    if (images.length > LIMITS.maxImages) issue("media", `Up to ${LIMITS.maxImages} photos per post.`);
    if (videos.length > LIMITS.maxVideos) issue("media", "Only one video per post.");
    if (images.some((m) => m.size_mb > LIMITS.imageMb)) issue("media", `Photos must be ${LIMITS.imageMb} MB or smaller.`);
    if (videos.some((m) => m.size_mb > LIMITS.videoMb)) issue("media", `Videos must be ${LIMITS.videoMb} MB or smaller.`);
    const anyPromo = v.promo_name || v.promo_start || v.promo_end || v.offer_terms;
    if (anyPromo && !v.promo_name) issue("promo_name", "Give the promotion a name.");
    if (anyPromo && !v.promo_start) issue("promo_start", "Add the promotion's start date.");
    if (v.promo_start && v.promo_end && v.promo_end < v.promo_start) issue("promo_end", "End date can't be before the start date.");
    if ((v.event_date || v.event_time) && !v.event_name) issue("event_name", "Give the event a name.");
    if (v.event_name && !v.event_date) issue("event_date", "Add the event date.");
    if (v.employee_shown && !v.employee_id) issue("employee_id", "Pick which employee is shown.");
  });

export type ContentSubmission = z.infer<typeof contentSubmissionSchema>;
export type FieldErrors = Partial<Record<keyof ContentSubmission | "form", string>>;

export function toFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const i of error.issues) {
    const key = (i.path[0] as keyof FieldErrors) ?? "form";
    out[key] ??= i.message;
  }
  return out;
}
