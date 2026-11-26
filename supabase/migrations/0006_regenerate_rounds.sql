-- Migration 0006: separate "auto-fixed" from "regenerated".
-- version_no now counts generation rounds: 1 = first drafts, +1 for each manager Regenerate (spec 6.1 caps
-- regeneration at 3, so up to version 4). The automatic rule-fix pass no longer bumps the version; it sets
-- auto_revised instead. Existing auto-fixed rows (version 2 with no regenerate) are converted.
ALTER TABLE generated_post DROP CONSTRAINT generated_post_version_no_check;
ALTER TABLE generated_post ADD CONSTRAINT generated_post_version_no_check CHECK (version_no BETWEEN 1 AND 4);
ALTER TABLE generated_post ADD COLUMN auto_revised BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE generated_post SET auto_revised = TRUE, version_no = 1 WHERE version_no = 2 AND regen_count = 0;
