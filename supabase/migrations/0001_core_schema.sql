-- Migration 0001: core schema from M3A (is3060-m3a-schema-2026-10-25.sql) with three planned fixes:
--   1. app_user.auth_user_id links each app user to a Supabase login.
--   2. generated_post.variant ('A' / 'B') holds the two caption options from FR-AI-04.
--   3. Row-level security comes in migration 0002.


CREATE TABLE app_user (
  user_id        INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auth_user_id   UUID         UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email          VARCHAR(120) NOT NULL UNIQUE,
  full_name      VARCHAR(100) NOT NULL,
  user_role      VARCHAR(20)  NOT NULL CHECK (user_role IN ('store_manager','corporate_reviewer','system_admin')),
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE access_event (
  event_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id        INT          NOT NULL REFERENCES app_user(user_id),
  event_type     VARCHAR(20)  NOT NULL CHECK (event_type IN ('login','logout','role_change','credential_change')),
  event_time     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE brand_guideline (
  guideline_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rule_type      VARCHAR(20)  NOT NULL CHECK (rule_type IN ('voice','banned_phrase','hashtag','template','visual')),
  rule_text      TEXT         NOT NULL,
  updated_by     INT          NOT NULL REFERENCES app_user(user_id),
  updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE platform (
  platform_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           VARCHAR(20)  NOT NULL UNIQUE CHECK (name IN ('facebook','instagram','tiktok','youtube')),
  account_type   VARCHAR(15)  NOT NULL CHECK (account_type IN ('store_owned','corporate')),
  direct_publish BOOLEAN      NOT NULL DEFAULT FALSE,          -- TRUE only for the store's Facebook page (BR-04)
  char_limit     SMALLINT     NOT NULL CHECK (char_limit > 0),
  hashtag_min    SMALLINT     NOT NULL DEFAULT 0,
  hashtag_max    SMALLINT     NOT NULL DEFAULT 0,
  credential_ref VARCHAR(120),                                  -- pointer to an encrypted secret, never the token itself
  CHECK (hashtag_max >= hashtag_min)
);

CREATE TABLE campaign (
  campaign_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           VARCHAR(80)  NOT NULL,
  campaign_type  VARCHAR(20)  NOT NULL CHECK (campaign_type IN ('promotion','event','seasonal','evergreen')),
  start_date     DATE         NOT NULL,
  end_date       DATE,
  offer_terms    VARCHAR(200),
  created_by     INT          NOT NULL REFERENCES app_user(user_id),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE TABLE content (
  content_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  campaign_id      INT          REFERENCES campaign(campaign_id),   -- optional: content may stand alone
  submitted_by     INT          NOT NULL REFERENCES app_user(user_id),
  content_category VARCHAR(30)  NOT NULL CHECK (content_category IN ('special','event','new_menu_item','behind_the_scenes',
                     'staff_spotlight','customer_photo','poll','pie_of_the_week','catering','community','origin_story')),
  content_type     VARCHAR(10)  NOT NULL CHECK (content_type IN ('text','image','video')),
  post_text        VARCHAR(2200) NOT NULL,
  menu_item        VARCHAR(80),
  target_audience  VARCHAR(30)  NOT NULL CHECK (target_audience IN ('ksu_students','families','local_professionals','catering_clients')),
  event_name       VARCHAR(80),
  event_start      TIMESTAMP,
  status           VARCHAR(20)  NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','generating','in_review','closed')),
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE content_media (
  media_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  content_id     INT          NOT NULL REFERENCES content(content_id) ON DELETE CASCADE,
  file_path      VARCHAR(255) NOT NULL,
  media_type     VARCHAR(10)  NOT NULL CHECK (media_type IN ('jpeg','png','mp4','mov')),
  size_mb        DECIMAL(6,1) NOT NULL,
  uploaded_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((media_type IN ('jpeg','png') AND size_mb <= 10) OR (media_type IN ('mp4','mov') AND size_mb <= 500))  -- FR-CD-02/03
);

CREATE TABLE employee (
  employee_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name      VARCHAR(100) NOT NULL,
  active         BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE TABLE consent_record (
  consent_id     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id    INT          NOT NULL REFERENCES employee(employee_id),
  content_id     INT          NOT NULL REFERENCES content(content_id) ON DELETE CASCADE,
  consent_state  VARCHAR(10)  NOT NULL CHECK (consent_state IN ('on_file','missing','revoked')),
  consent_date   DATE,
  UNIQUE (employee_id, content_id),
  CHECK (consent_state <> 'on_file' OR consent_date IS NOT NULL)
);

CREATE TABLE generated_post (
  post_id           INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  content_id        INT           NOT NULL REFERENCES content(content_id) ON DELETE CASCADE,
  platform_id       INT           NOT NULL REFERENCES platform(platform_id),
  caption_text      VARCHAR(2200) NOT NULL,
  hook_text         VARCHAR(100),
  hashtags          VARCHAR(500),
  yt_title          VARCHAR(100),
  yt_description    TEXT,
  cta_text          VARCHAR(150)  NOT NULL,
  media_path        VARCHAR(255),
  version_no        SMALLINT      NOT NULL DEFAULT 1 CHECK (version_no BETWEEN 1 AND 3),
  variant           CHAR(1)       NOT NULL DEFAULT 'A' CHECK (variant IN ('A','B')),
  regen_count       SMALLINT      NOT NULL DEFAULT 0 CHECK (regen_count BETWEEN 0 AND 3),
  ai_service        VARCHAR(40)   NOT NULL,
  uses_brand_assets BOOLEAN       NOT NULL DEFAULT TRUE,
  approval_status   VARCHAR(20)   NOT NULL DEFAULT 'pending_store' CHECK (approval_status IN
                      ('pending_store','pending_corporate','approved','rejected','published','exported')),
  created_at        TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (content_id, platform_id, version_no, variant)
);

CREATE TABLE approval_record (
  approval_id       INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id           INT          NOT NULL REFERENCES generated_post(post_id) ON DELETE CASCADE,
  approver_id       INT          NOT NULL REFERENCES app_user(user_id),
  approval_tier     VARCHAR(10)  NOT NULL CHECK (approval_tier IN ('store','corporate')),
  approval_action   VARCHAR(12)  NOT NULL CHECK (approval_action IN ('approve','edit','regenerate','reject')),
  reviewer_feedback VARCHAR(500),
  decided_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (approval_action NOT IN ('regenerate','reject') OR reviewer_feedback IS NOT NULL)
);

CREATE TABLE schedule (
  schedule_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id        INT          NOT NULL UNIQUE REFERENCES generated_post(post_id) ON DELETE CASCADE,
  publish_mode   VARCHAR(10)  NOT NULL CHECK (publish_mode IN ('now','scheduled')),
  scheduled_time TIMESTAMP,
  timezone       VARCHAR(40)  NOT NULL DEFAULT 'America/New_York',
  CHECK (publish_mode = 'now' OR scheduled_time IS NOT NULL)
);

CREATE TABLE publication (
  publication_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id          INT          NOT NULL REFERENCES generated_post(post_id),
  publish_method   VARCHAR(10)  NOT NULL CHECK (publish_method IN ('direct','export')),
  publish_status   VARCHAR(12)  NOT NULL CHECK (publish_status IN ('scheduled','published','failed','exported')),
  platform_post_id VARCHAR(64),
  published_at     TIMESTAMP,
  error_message    VARCHAR(500),
  CHECK (publish_status <> 'failed' OR error_message IS NOT NULL)
);

CREATE TABLE engagement_metric (
  metric_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  publication_id INT          NOT NULL REFERENCES publication(publication_id) ON DELETE CASCADE,
  metrics_date   DATE         NOT NULL,
  reach          INT          NOT NULL DEFAULT 0 CHECK (reach >= 0),
  likes          INT          NOT NULL DEFAULT 0 CHECK (likes >= 0),
  comments       INT          NOT NULL DEFAULT 0 CHECK (comments >= 0),
  shares         INT          NOT NULL DEFAULT 0 CHECK (shares >= 0),
  UNIQUE (publication_id, metrics_date)
);

CREATE TABLE ad_budget (
  budget_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  budget_month   DATE          NOT NULL UNIQUE,                 -- first day of the month
  monthly_cap    DECIMAL(7,2)  NOT NULL CHECK (monthly_cap >= 0),
  approved_by    INT           NOT NULL REFERENCES app_user(user_id)   -- corporate reviewer (BR-14)
);

CREATE TABLE ad_campaign (
  ad_campaign_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  publication_id   INT          NOT NULL REFERENCES publication(publication_id),   -- only published posts (BR-15)
  budget_id        INT          NOT NULL REFERENCES ad_budget(budget_id),
  requested_by     INT          NOT NULL REFERENCES app_user(user_id),
  approved_by      INT          REFERENCES app_user(user_id),                      -- NULL until corporate decides
  ad_objective     VARCHAR(20)  NOT NULL DEFAULT 'store_traffic' CHECK (ad_objective IN ('store_traffic','local_awareness')),
  daily_budget     DECIMAL(6,2) NOT NULL CHECK (daily_budget > 0),
  ad_start         DATE         NOT NULL,
  ad_end           DATE         NOT NULL,
  target_radius_mi SMALLINT     NOT NULL DEFAULT 5 CHECK (target_radius_mi BETWEEN 1 AND 25),
  ad_placements    VARCHAR(60)  NOT NULL DEFAULT 'facebook_feed,instagram_feed',
  ad_status        VARCHAR(20)  NOT NULL DEFAULT 'requested' CHECK (ad_status IN
                     ('requested','pending_corporate','approved','running','completed','declined')),
  ad_reach         INT          NOT NULL DEFAULT 0,
  ad_clicks        INT          NOT NULL DEFAULT 0,
  ad_spend         DECIMAL(7,2) NOT NULL DEFAULT 0,
  CHECK (ad_end >= ad_start),
  CHECK (ad_status NOT IN ('approved','running','completed') OR approved_by IS NOT NULL)   -- BR-14
);
