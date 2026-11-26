"use client";
import { useActionState, useState, useTransition, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { AUDIENCES, CATEGORIES, IMAGE_TYPES, LIMITS, MENU_ITEMS, PLATFORMS, VIDEO_TYPES } from "@/lib/content-options";
import { contentSubmissionSchema, toFieldErrors, type FieldErrors } from "@/lib/content-schema";
import { createContent, type CreateState } from "./actions";

type Picked = { file: File; kind: "image" | "video" };
const STEPS = ["Create", "Review AI posts", "Approve", "Publish"];
const ext = (f: File) => (f.type === "image/png" ? "png" : f.type === "image/jpeg" ? "jpeg" : f.type === "video/quicktime" ? "mov" : "mp4");
const mb = (f: File) => f.size / (1024 * 1024);
const sizeLabel = (f: File) => (f.size < 1024 * 1024 ? `${Math.max(1, Math.round(f.size / 1024))} KB` : `${mb(f).toFixed(1)} MB`);

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p role="alert" className="mt-1 text-sm font-semibold text-red-700">{msg}</p> : null;
}

export function CreateForm({ employees, uploadFolder }: { employees: { employee_id: number; full_name: string }[]; uploadFolder: string }) {
  const [serverState, formAction] = useActionState<CreateState, FormData>(createContent, {});
  const [pending, startTransition] = useTransition();
  const [clientErrors, setClientErrors] = useState<FieldErrors>({});
  const [edited, setEdited] = useState(false); // any change after a check hides old messages
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(["facebook", "instagram"]);
  const [files, setFiles] = useState<Picked[]>([]);
  const [showDetails, setShowDetails] = useState(false);
  const [employeeShown, setEmployeeShown] = useState<boolean | null>(null);
  const errors = edited ? {} : { ...serverState.errors, ...clientErrors };
  const touch = () => setEdited(true);
  const hasVideo = files.some((f) => f.kind === "video");

  function addFiles(list: FileList | null) {
    const next: Picked[] = [];
    for (const file of Array.from(list ?? [])) {
      if ((IMAGE_TYPES as readonly string[]).includes(file.type)) next.push({ file, kind: "image" });
      else if ((VIDEO_TYPES as readonly string[]).includes(file.type)) next.push({ file, kind: "video" });
      else { setEdited(false); setClientErrors({ media: `${file.name}: use JPEG, PNG, MP4, or MOV.` }); continue; }
    }
    setFiles((cur) => [...cur, ...next]);
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const intent = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "draft" ? "draft" : "generate";
    const fd = new FormData(e.currentTarget);
    const get = (k: string) => (fd.get(k) as string) || undefined;
    const payload = {
      intent, content_category: category, post_text: text, menu_item: get("menu_item"), target_audience: get("target_audience"),
      target_platforms: platforms, promo_name: get("promo_name"), promo_start: get("promo_start"), promo_end: get("promo_end"),
      offer_terms: get("offer_terms"), event_name: get("event_name"), event_date: get("event_date"), event_time: get("event_time"),
      employee_shown: employeeShown === true, employee_id: get("employee_id"), consent_on_file: fd.get("consent_on_file") === "on",
      media: files.map(({ file }) => ({ path: "pending", media_type: ext(file), size_mb: mb(file) })),
    };
    // Same rules as the server, checked first so nothing uploads for a form that would be rejected.
    const check = contentSubmissionSchema.safeParse(payload);
    setEdited(false);
    if (!check.success) { setClientErrors(toFieldErrors(check.error)); return; }
    setClientErrors({});

    startTransition(async () => {
      const supabase = createClient();
      const media = [];
      for (const [i, { file }] of files.entries()) {
        setStatus(`Uploading ${i + 1} of ${files.length}: ${file.name}`);
        const path = `${uploadFolder}/${crypto.randomUUID()}.${ext(file)}`;
        const { error } = await supabase.storage.from("media").upload(path, file, { contentType: file.type });
        if (error) { setEdited(false); setClientErrors({ media: `${file.name} didn't upload: ${error.message}` }); setStatus(""); return; }
        media.push({ path, media_type: ext(file), size_mb: mb(file) });
      }
      setStatus(intent === "draft" ? "Saving draft…" : "Saving and sending to the AI…");
      const out = new FormData();
      out.set("payload", JSON.stringify({ ...payload, media }));
      // After the awaits above, re-enter a transition so React tracks the pending state.
      startTransition(() => formAction(out));
    });
  }

  return (
    <form onSubmit={submit} onChange={touch} noValidate className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">Create content</h1>
        <ol className="flex flex-wrap gap-2 text-sm font-semibold">
          {STEPS.map((s, i) => (
            <li key={s} className={`rounded-full border px-4 py-1 ${i === 0 ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 text-stone-500"}`}>{i + 1} {s}</li>
          ))}
        </ol>
      </div>

      <section>
        <p className="text-sm font-semibold">What kind of post is this?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map(([id, label]) => (
            <button type="button" key={id} onClick={() => { setCategory(id); touch(); }} aria-pressed={category === id}
              className={`rounded-full border px-4 py-2 text-sm font-semibold ${category === id ? "border-stone-900 bg-stone-900 text-white" : "border-stone-400 bg-white hover:bg-stone-100"}`}>
              {label}
            </button>
          ))}
        </div>
        <FieldError msg={errors.content_category} />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div>
            <label htmlFor="post_text" className="text-sm font-semibold">Post text *</label>
            <textarea id="post_text" value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={LIMITS.textMax}
              placeholder="Watch us hand-batter every piece before it hits the fryer..."
              className="mt-1 w-full rounded-md border border-stone-400 bg-white px-3 py-2" />
            <p className="text-right text-xs text-stone-500">{text.length} / {LIMITS.textMax}</p>
            <FieldError msg={errors.post_text} />
          </div>

          <div>
            <label htmlFor="files" className="text-sm font-semibold">Photos or video</label>
            <label htmlFor="files" className="mt-1 flex cursor-pointer flex-col items-center rounded-md border-2 border-dashed border-stone-400 bg-white px-4 py-6 text-center hover:bg-stone-50">
              <span className="font-semibold text-stone-700">Tap to add photos or a video</span>
              <span className="mt-1 text-xs text-stone-500">JPEG / PNG up to {LIMITS.imageMb} MB (max {LIMITS.maxImages}) · one MP4 / MOV up to {LIMITS.videoMb} MB</span>
            </label>
            <input id="files" type="file" multiple accept="image/jpeg,image/png,video/mp4,video/quicktime" className="sr-only"
              onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            {files.length > 0 && (
              <ul className="mt-2 space-y-1 text-sm">
                {files.map(({ file, kind }, i) => (
                  <li key={i} className="flex items-center justify-between rounded border border-stone-200 bg-white px-3 py-1.5">
                    <span>{kind === "video" ? "🎬" : "🖼️"} {file.name} · {sizeLabel(file)}</span>
                    <button type="button" onClick={() => { setFiles((cur) => cur.filter((_, j) => j !== i)); touch(); }} className="text-sm font-semibold text-red-700">Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <FieldError msg={errors.media} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="menu_item" className="text-sm font-semibold">Menu item</label>
              <select id="menu_item" name="menu_item" defaultValue="" className="mt-1 w-full rounded-md border border-stone-400 bg-white px-3 py-2">
                <option value="">None</option>
                {MENU_ITEMS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="target_audience" className="text-sm font-semibold">Who is this for? *</label>
              <select id="target_audience" name="target_audience" defaultValue="" className="mt-1 w-full rounded-md border border-stone-400 bg-white px-3 py-2">
                <option value="" disabled>Choose…</option>
                {AUDIENCES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              <FieldError msg={errors.target_audience} />
            </div>
          </div>

          <div className="rounded-md border border-stone-300 bg-stone-100">
            <button type="button" onClick={() => setShowDetails((s) => !s)} className="w-full px-4 py-3 text-left text-sm font-semibold">
              {showDetails ? "▾" : "▸"} Add promotion or event details (dates, offer, event time)
            </button>
            {/* Kept mounted when collapsed so typed values are not lost. */}
            <div className={`grid gap-3 border-t border-stone-300 bg-white p-4 sm:grid-cols-2 ${showDetails ? "" : "hidden"}`}>
              <input name="promo_name" placeholder="Promotion name" className="rounded-md border border-stone-400 px-3 py-2" />
              <input name="offer_terms" placeholder="Offer (e.g. free pie with any plate)" className="rounded-md border border-stone-400 px-3 py-2" />
              <label className="text-xs text-stone-600">Starts<input name="promo_start" type="date" className="mt-1 w-full rounded-md border border-stone-400 px-3 py-2" /></label>
              <label className="text-xs text-stone-600">Ends<input name="promo_end" type="date" className="mt-1 w-full rounded-md border border-stone-400 px-3 py-2" /></label>
              <input name="event_name" placeholder="Event name" className="rounded-md border border-stone-400 px-3 py-2 sm:col-span-2" />
              <label className="text-xs text-stone-600">Event date<input name="event_date" type="date" className="mt-1 w-full rounded-md border border-stone-400 px-3 py-2" /></label>
              <label className="text-xs text-stone-600">Start time<input name="event_time" type="time" className="mt-1 w-full rounded-md border border-stone-400 px-3 py-2" /></label>
              <div className="sm:col-span-2">
                <FieldError msg={errors.promo_name ?? errors.promo_start ?? errors.promo_end ?? errors.event_name ?? errors.event_date} />
              </div>
            </div>
            {!showDetails && <FieldError msg={errors.promo_name ?? errors.promo_start ?? errors.promo_end ?? errors.event_name ?? errors.event_date} />}
          </div>
        </div>

        <div className="space-y-5">
          <fieldset className="rounded-md border border-stone-300 bg-white p-4">
            <legend className="px-1 text-sm font-semibold">Where should it go? *</legend>
            <div className="space-y-3">
              {PLATFORMS.map((p) => (
                <label key={p.id} className="flex flex-wrap items-center gap-3">
                  <input type="checkbox" className="h-5 w-5" checked={platforms.includes(p.id)}
                    onChange={(e) => setPlatforms((cur) => (e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id)))} />
                  <span className="font-semibold">{p.label}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${p.id === "facebook" ? "border-green-700 text-green-800" : "border-blue-700 text-blue-800"}`}>{p.route}</span>
                  {p.needsVideo && platforms.includes(p.id) && !hasVideo && <span className="text-xs font-semibold text-amber-700">Add a video or this one will be skipped</span>}
                </label>
              ))}
            </div>
            <p className="mt-3 text-xs text-stone-600">Corporate controls Instagram, TikTok, and YouTube, so those become export packages (BR-04).</p>
            <FieldError msg={errors.target_platforms} />
          </fieldset>

          <fieldset className="rounded-md border border-stone-300 bg-white p-4">
            <legend className="px-1 text-sm font-semibold">Is an employee shown in the photo or video?</legend>
            <div className="flex gap-2">
              {[true, false].map((val) => (
                <button type="button" key={String(val)} onClick={() => { setEmployeeShown(val); touch(); }} aria-pressed={employeeShown === val}
                  className={`rounded-md border px-5 py-2 font-semibold ${employeeShown === val ? "border-stone-900 bg-stone-900 text-white" : "border-stone-400"}`}>{val ? "Yes" : "No"}</button>
              ))}
            </div>
            {employeeShown && (
              <div className="mt-3 space-y-2">
                <select name="employee_id" defaultValue="" className="w-full rounded-md border border-stone-400 bg-white px-3 py-2">
                  <option value="" disabled>Which employee?</option>
                  {employees.map((em) => <option key={em.employee_id} value={em.employee_id}>{em.full_name}</option>)}
                </select>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consent_on_file" className="h-4 w-4" /> Their signed consent form is on file</label>
                <p className="text-xs text-stone-600">Without consent, the post can&apos;t be approved (BR-06).</p>
                <FieldError msg={errors.employee_id} />
              </div>
            )}
          </fieldset>

          {errors.form && <p role="alert" className="rounded-md border border-red-700 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{errors.form}</p>}
          {status && pending && <p className="text-sm font-semibold text-stone-700">{status}</p>}

          <div className="flex flex-wrap justify-between gap-3">
            <button type="submit" value="draft" disabled={pending} className="rounded-md border border-stone-900 bg-white px-5 py-3 font-semibold disabled:opacity-60">Save as draft</button>
            <button type="submit" value="generate" disabled={pending} className="rounded-md bg-stone-900 px-6 py-3 font-semibold text-white disabled:opacity-60">{pending ? "Working…" : "Generate posts →"}</button>
          </div>
        </div>
      </div>
    </form>
  );
}
