import "server-only";
// The same platform rule checker the n8n workflow runs (spec 6.4), reused to check a manager's edits.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const generate = require("../../n8n/lib/generate.js") as {
  validateDraft: (platform: string, v: DraftText, rule: PlatformRule, brandRules: BrandRule[], otherCaptions: string[]) => string[];
};

export type DraftText = { caption: string; hook: string | null; hashtags: string[]; yt_title: string | null; yt_description: string | null; cta: string };
export type PlatformRule = { char_limit: number; hashtag_min: number; hashtag_max: number };
export type BrandRule = { rule_type: string; rule_text: string };

export const validateDraft = generate.validateDraft;
