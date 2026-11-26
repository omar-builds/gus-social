import { z } from "zod";

// Public values are inlined into the browser bundle at build time (NEXT_PUBLIC_ prefix).
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url().regex(/^https:\/\/[a-z0-9]+\.supabase\.co$/, "should be just https://<project>.supabase.co"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20, "missing Supabase publishable key"),
});

// Server-only secrets. Facebook and Gmail stay optional until the publishing steps need them.
export const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, "missing Supabase secret key"),
  GEMINI_API_KEY: z.string().min(20, "missing Gemini API key"),
  N8N_WEBHOOK_SECRET: z.string().min(32, "webhook secret must be at least 32 characters"),
  N8N_BASE_URL: z.url().default("http://localhost:5678"),
  FB_PAGE_ID: z.string().optional().default(""),
  FB_PAGE_ACCESS_TOKEN: z.string().optional().default(""),
  SMTP_USER: z.string().optional().default(""),
  SMTP_APP_PASSWORD: z.string().optional().default(""),
});

export function formatEnvError(error: z.ZodError): string {
  const lines = error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  return `Missing or invalid settings in .env.local:\n${lines.join("\n")}`;
}
