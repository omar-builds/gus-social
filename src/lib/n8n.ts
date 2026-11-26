import "server-only";
import { serverEnv } from "@/lib/env.server";

type Result = { ok: true; data: Record<string, unknown> } | { ok: false; reason: string };

// Calls an n8n workflow through its webhook. The shared secret proves the call came from this dashboard.
//  - "generate" (WF1) answers 202 at once and keeps working in the background.
//  - "route-approval" (WF2) answers when the decision has been applied, with a result message.
export async function callWorkflow(path: "generate" | "route-approval" | "publish", body: Record<string, unknown>, timeoutMs = 15000): Promise<Result> {
  try {
    const res = await fetch(`${serverEnv.N8N_BASE_URL}/webhook/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-secret": serverEnv.N8N_WEBHOOK_SECRET },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 200 || res.status === 202) return { ok: true, data };
    return { ok: false, reason: `the automation service answered ${res.status}` };
  } catch {
    return { ok: false, reason: "the automation service (n8n) isn't running" };
  }
}

export const triggerWorkflow = (path: "generate", body: Record<string, unknown>) => callWorkflow(path, body, 8000);
