-- Migration 0005: let the Generate workflow report back.
-- content.generation_note: why a platform was skipped, or why generation failed ("AI busy, try again").
-- generated_post.rule_issues: platform rules a draft still breaks after one automatic revision (spec 6.4),
-- shown on the review screen so a person fixes them before approving. Empty array = all checks passed.
ALTER TABLE content ADD COLUMN generation_note TEXT;
ALTER TABLE generated_post ADD COLUMN rule_issues TEXT[] NOT NULL DEFAULT '{}';
