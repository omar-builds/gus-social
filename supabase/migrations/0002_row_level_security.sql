-- Migration 0002: row-level security.
-- Roles come from app_user.user_role (BR-11). The n8n workflows use the service key, which bypasses RLS,
-- so anything only the system should write (drafts, publications, metrics) has no write policy here.

-- Helpers: look up the signed-in person's app role and id. SECURITY DEFINER so policies can read
-- app_user without recursing into app_user's own policies.
CREATE FUNCTION public.current_app_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT user_role FROM app_user WHERE auth_user_id = auth.uid()
$$;

CREATE FUNCTION public.current_app_user_id() RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT user_id FROM app_user WHERE auth_user_id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.current_app_role(), public.current_app_user_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_app_role(), public.current_app_user_id() TO authenticated;

-- Nobody signed out gets anything; signed-in users get table access, then RLS narrows it row by row.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['app_user','access_event','brand_guideline','platform','campaign','content',
    'content_media','employee','consent_record','generated_post','approval_record','schedule','publication',
    'engagement_metric','ad_budget','ad_campaign'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

-- Reference data: everyone signed in can read; only the admin changes it.
CREATE POLICY app_user_read ON app_user FOR SELECT TO authenticated USING (true);
CREATE POLICY app_user_admin ON app_user FOR ALL TO authenticated
  USING (current_app_role() = 'system_admin') WITH CHECK (current_app_role() = 'system_admin');

CREATE POLICY platform_read ON platform FOR SELECT TO authenticated USING (true);
CREATE POLICY platform_admin ON platform FOR ALL TO authenticated
  USING (current_app_role() = 'system_admin') WITH CHECK (current_app_role() = 'system_admin');

CREATE POLICY guideline_read ON brand_guideline FOR SELECT TO authenticated USING (true);
CREATE POLICY guideline_write ON brand_guideline FOR ALL TO authenticated
  USING (current_app_role() IN ('system_admin','corporate_reviewer'))
  WITH CHECK (current_app_role() IN ('system_admin','corporate_reviewer') AND updated_by = current_app_user_id());

CREATE POLICY access_event_admin_read ON access_event FOR SELECT TO authenticated
  USING (current_app_role() = 'system_admin');

-- Store content: the manager creates and edits it; corporate and admin can read it.
CREATE POLICY campaign_read ON campaign FOR SELECT TO authenticated USING (true);
CREATE POLICY campaign_manager ON campaign FOR ALL TO authenticated
  USING (current_app_role() = 'store_manager')
  WITH CHECK (current_app_role() = 'store_manager' AND created_by = current_app_user_id());

CREATE POLICY content_read ON content FOR SELECT TO authenticated USING (true);
CREATE POLICY content_manager ON content FOR ALL TO authenticated
  USING (current_app_role() = 'store_manager')
  WITH CHECK (current_app_role() = 'store_manager' AND submitted_by = current_app_user_id());

CREATE POLICY media_read ON content_media FOR SELECT TO authenticated USING (true);
CREATE POLICY media_manager ON content_media FOR ALL TO authenticated
  USING (current_app_role() = 'store_manager') WITH CHECK (current_app_role() = 'store_manager');

CREATE POLICY employee_read ON employee FOR SELECT TO authenticated USING (true);
CREATE POLICY employee_manager ON employee FOR ALL TO authenticated
  USING (current_app_role() = 'store_manager') WITH CHECK (current_app_role() = 'store_manager');

CREATE POLICY consent_read ON consent_record FOR SELECT TO authenticated USING (true);
CREATE POLICY consent_manager ON consent_record FOR ALL TO authenticated
  USING (current_app_role() = 'store_manager') WITH CHECK (current_app_role() = 'store_manager');

-- AI drafts: written by n8n. The manager may edit only the wording, and only while the post waits on the
-- store (FR-AP-03). Status and uses_brand_assets stay system-controlled so nobody can skip corporate review;
-- n8n moves a post between statuses after reading approval_record.
REVOKE INSERT, UPDATE, DELETE ON public.generated_post FROM authenticated;
GRANT UPDATE (caption_text, hook_text, hashtags, yt_title, yt_description, cta_text) ON public.generated_post TO authenticated;
CREATE POLICY post_read ON generated_post FOR SELECT TO authenticated USING (true);
CREATE POLICY post_manager_edit ON generated_post FOR UPDATE TO authenticated
  USING (current_app_role() = 'store_manager' AND approval_status = 'pending_store')
  WITH CHECK (current_app_role() = 'store_manager' AND approval_status = 'pending_store');

-- Approvals (BR-02, BR-03): each role can only record a decision for its own tier, as itself.
CREATE POLICY approval_read ON approval_record FOR SELECT TO authenticated USING (true);
CREATE POLICY approval_store_tier ON approval_record FOR INSERT TO authenticated
  WITH CHECK (current_app_role() = 'store_manager' AND approval_tier = 'store' AND approver_id = current_app_user_id());
CREATE POLICY approval_corporate_tier ON approval_record FOR INSERT TO authenticated
  WITH CHECK (current_app_role() = 'corporate_reviewer' AND approval_tier = 'corporate' AND approver_id = current_app_user_id());

-- Scheduling is the manager's call; publications and metrics are written only by n8n.
CREATE POLICY schedule_read ON schedule FOR SELECT TO authenticated USING (true);
CREATE POLICY schedule_manager ON schedule FOR ALL TO authenticated
  USING (current_app_role() = 'store_manager') WITH CHECK (current_app_role() = 'store_manager');

CREATE POLICY publication_read ON publication FOR SELECT TO authenticated USING (true);
CREATE POLICY metric_read ON engagement_metric FOR SELECT TO authenticated USING (true);

-- Paid ads (BR-14, BR-15): corporate sets the budget and decides; the manager requests.
CREATE POLICY budget_read ON ad_budget FOR SELECT TO authenticated USING (true);
CREATE POLICY budget_corporate ON ad_budget FOR ALL TO authenticated
  USING (current_app_role() = 'corporate_reviewer')
  WITH CHECK (current_app_role() = 'corporate_reviewer' AND approved_by = current_app_user_id());

CREATE POLICY ad_read ON ad_campaign FOR SELECT TO authenticated USING (true);
CREATE POLICY ad_manager_request ON ad_campaign FOR INSERT TO authenticated
  WITH CHECK (current_app_role() = 'store_manager' AND requested_by = current_app_user_id()
              AND approved_by IS NULL AND ad_status IN ('requested','pending_corporate'));
CREATE POLICY ad_corporate_decide ON ad_campaign FOR UPDATE TO authenticated
  USING (current_app_role() = 'corporate_reviewer')
  WITH CHECK (current_app_role() = 'corporate_reviewer');
