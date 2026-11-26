-- Migration 0004: store which platforms the manager picked on Create Content (FR-CD-05).
-- M3A only recorded platforms once posts were generated (GeneratedPost), so the choice made before
-- generation had nowhere to live. Documented as a design change in the M4 write-up.
ALTER TABLE content
  ADD COLUMN target_platforms TEXT[] NOT NULL DEFAULT '{}'
  CHECK (target_platforms <@ ARRAY['facebook','instagram','tiktok','youtube']::TEXT[]);
