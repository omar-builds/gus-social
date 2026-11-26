import "server-only";
import { serverEnv } from "@/lib/env.server";

// Starts an n8n workflow through its webhook. The shared secret proves the call came from this dashboard.
// n8n answers 202 right away and keeps working in the background, so this only waits a few seconds.
export async function triggerWorkflow(path: "generate", body: Record<string, unknown>): Promise<{ ok: true } | { ok: false; reason: string }> {
  try {
    const res = await fetch(`${serverEnv.N8N_BASE_URL}/webhook/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-secret": serverEnv.N8N_WEBHOOK_SECRET },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 202) return { ok: true };
    return { ok: false, reason: `the automation service answered ${res.status}` };
  } catch {
    return { ok: false, reason: "the automation service (n8n) isn't running" };
  }
}
