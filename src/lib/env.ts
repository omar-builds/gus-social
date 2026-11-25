import { formatEnvError, publicEnvSchema } from "./env-schema";

// Each variable is referenced by its full name so Next.js can inline it for the browser.
const parsed = publicEnvSchema.safeParse({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
});
if (!parsed.success) throw new Error(formatEnvError(parsed.error));

export const publicEnv = parsed.data;
