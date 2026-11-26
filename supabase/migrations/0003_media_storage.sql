-- Migration 0003: private bucket for uploaded photos/videos and export packages.
-- 50 MB per file: the Supabase free tier's upload cap (FR-CD-03's 500 MB is documented as designed-only).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('media', 'media', false, 52428800,
        ARRAY['image/jpeg','image/png','video/mp4','video/quicktime','application/json','application/zip']);

CREATE POLICY media_bucket_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'media');
CREATE POLICY media_bucket_upload ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media' AND public.current_app_role() = 'store_manager');
CREATE POLICY media_bucket_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'media' AND public.current_app_role() = 'store_manager');
