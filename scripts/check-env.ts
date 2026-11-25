// Done-check for Step 0.3: real settings pass, and a missing key fails with a clear message.
// Run: node --env-file=.env.local scripts/check-env.ts
import { formatEnvError, serverEnvSchema } from "../src/lib/env-schema.ts";

const real = serverEnvSchema.safeParse(process.env);
console.log("real .env.local:", real.success ? "valid" : formatEnvError(real.error));

const broken = serverEnvSchema.safeParse({ ...process.env, GEMINI_API_KEY: "" });
console.log("with Gemini key removed:", broken.success ? "UNEXPECTEDLY valid" : "\n" + formatEnvError(broken.error));
