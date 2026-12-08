BEGIN;

CREATE TABLE IF NOT EXISTS public.video_lifecycle_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_upload_bytes BIGINT NOT NULL DEFAULT 104857600 CHECK (max_upload_bytes > 0),
  max_duration_seconds INTEGER NOT NULL DEFAULT 60 CHECK (max_duration_seconds > 0),
  max_width INTEGER NOT NULL DEFAULT 1920 CHECK (max_width > 0),
  max_height INTEGER NOT NULL DEFAULT 1080 CHECK (max_height > 0),
  accepted_mime_types TEXT[] NOT NULL DEFAULT ARRAY[
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ],
  cleanup_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  migration_dry_run BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT
);

INSERT INTO public.video_lifecycle_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.video_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name TEXT NOT NULL,
  lifecycle_state TEXT NOT NULL DEFAULT 'upload_pending'
    CHECK (lifecycle_state IN (
      'legacy_protected',
      'upload_pending',
      'upload_failed',
      'uploaded',
      'processing',
      'ready',
      'publishing',
      'published',
      'pending_deletion',
      'deleting',
      'cleanup_failed'
    )),
  origin TEXT NOT NULL DEFAULT 'uploaded'
    CHECK (origin IN ('legacy', 'uploaded')),
  legacy_protected BOOLEAN NOT NULL DEFAULT FALSE,
  legacy_url TEXT,
  declared_mime_type TEXT,
  detected_mime_type TEXT,
  original_size_bytes BIGINT CHECK (original_size_bytes IS NULL OR original_size_bytes >= 0),
  duration_ms BIGINT CHECK (duration_ms IS NULL OR duration_ms >= 0),
  width INTEGER CHECK (width IS NULL OR width >= 0),
  height INTEGER CHECK (height IS NULL OR height >= 0),
  source_sha256 TEXT,
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ,
  delete_after TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (origin = 'legacy' AND legacy_protected AND lifecycle_state = 'legacy_protected' AND legacy_url IS NOT NULL)
    OR (origin = 'uploaded' AND NOT legacy_protected AND legacy_url IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.video_asset_objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.video_assets(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN (
    'original',
    'staging_webm',
    'staging_mp4',
    'staging_poster',
    'published_webm',
    'published_mp4',
    'published_poster',
    'legacy_video'
  )),
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('supabase_storage', 'r2', 'legacy')),
  access_level TEXT NOT NULL CHECK (access_level IN ('private', 'public', 'legacy')),
  bucket_name TEXT,
  object_key TEXT NOT NULL,
  public_url TEXT,
  mime_type TEXT,
  size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes >= 0),
  sha256 TEXT,
  deletion_state TEXT NOT NULL DEFAULT 'present'
    CHECK (deletion_state IN ('present', 'deleted', 'failed')),
  last_deletion_error TEXT,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (asset_id, role),
  CHECK (
    (storage_provider = 'legacy' AND access_level = 'legacy' AND bucket_name IS NULL)
    OR (storage_provider <> 'legacy' AND access_level IN ('private', 'public') AND bucket_name IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS video_asset_objects_storage_key_unique
  ON public.video_asset_objects (storage_provider, bucket_name, object_key)
  WHERE storage_provider <> 'legacy';

CREATE TABLE IF NOT EXISTS public.video_processing_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL REFERENCES public.video_assets(id) ON DELETE CASCADE,
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt > 0),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  stage TEXT NOT NULL DEFAULT 'queued',
  progress_percent SMALLINT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  task_name TEXT,
  error_code TEXT,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  heartbeat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (asset_id, attempt)
);

CREATE UNIQUE INDEX IF NOT EXISTS video_processing_jobs_one_active_per_asset
  ON public.video_processing_jobs (asset_id)
  WHERE status IN ('queued', 'processing');

CREATE OR REPLACE FUNCTION public.claim_video_processing_job(p_job_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.video_processing_jobs%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
BEGIN
  SELECT * INTO v_job
  FROM public.video_processing_jobs
  WHERE id = p_job_id
  FOR UPDATE;

  IF NOT FOUND OR v_job.status NOT IN ('queued', 'processing') THEN
    RETURN FALSE;
  END IF;

  IF v_job.status = 'processing'
     AND COALESCE(v_job.heartbeat_at, v_job.started_at, v_job.updated_at, v_job.created_at)
       >= NOW() - INTERVAL '30 minutes' THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_asset
  FROM public.video_assets
  WHERE id = v_job.asset_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_asset.origin <> 'uploaded'
     OR v_asset.legacy_protected
     OR v_asset.lifecycle_state NOT IN ('uploaded', 'processing') THEN
    RETURN FALSE;
  END IF;

  UPDATE public.video_assets
  SET lifecycle_state = 'processing', updated_at = NOW()
  WHERE id = v_asset.id;

  UPDATE public.video_processing_jobs
  SET status = 'processing',
      stage = CASE WHEN v_job.status = 'queued' THEN 'starting' ELSE v_job.stage END,
      started_at = COALESCE(v_job.started_at, NOW()),
      heartbeat_at = NOW(),
      error_code = NULL,
      error_message = NULL,
      updated_at = NOW()
  WHERE id = p_job_id;

  RETURN TRUE;
END;
$$;

CREATE TABLE IF NOT EXISTS public.video_asset_placements (
  placement_key TEXT PRIMARY KEY,
  asset_id UUID NOT NULL,
  updated_by TEXT NOT NULL DEFAULT 'migration',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.video_asset_placements'::regclass
      AND conname = 'video_asset_placements_asset_id_fkey'
  ) THEN
    ALTER TABLE public.video_asset_placements
      ADD CONSTRAINT video_asset_placements_asset_id_fkey
      FOREIGN KEY (asset_id) REFERENCES public.video_assets(id) ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.video_asset_placements'::regclass
      AND conname = 'video_asset_placements_placement_key_check'
  ) THEN
    ALTER TABLE public.video_asset_placements
      ADD CONSTRAINT video_asset_placements_placement_key_check
      CHECK (placement_key IN (
        'homepage.hero',
        'about-us.hero',
        'residential-cleaning.hero',
        'airbnb-cleaning.hero',
        'commercial-cleaning.hero'
      ));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_video_asset_placement_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_state TEXT;
  v_old_state TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Video placements cannot be deleted outside a lifecycle operation';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.placement_key IS DISTINCT FROM OLD.placement_key THEN
    RAISE EXCEPTION 'Video placement keys are immutable';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.asset_id IS DISTINCT FROM OLD.asset_id THEN
    PERFORM 1
    FROM public.video_assets
    WHERE id IN (OLD.asset_id, NEW.asset_id)
    ORDER BY id
    FOR UPDATE;

    SELECT lifecycle_state INTO v_old_state
    FROM public.video_assets
    WHERE id = OLD.asset_id
    ;

    IF v_old_state = 'deleting' THEN
      RAISE EXCEPTION 'A video placement cannot change while its previous asset is deleting';
    END IF;
  END IF;

  -- Serialize every placement write with a cleanup claim on its target asset.
  SELECT lifecycle_state INTO v_target_state
  FROM public.video_assets
  WHERE id = NEW.asset_id
  FOR UPDATE;

  IF NOT FOUND OR v_target_state NOT IN (
    'publishing',
    'pending_deletion',
    'legacy_protected'
  ) THEN
    RAISE EXCEPTION 'Video placement target is not in a publishable lifecycle state';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS video_asset_placements_guard_mutation ON public.video_asset_placements;
CREATE TRIGGER video_asset_placements_guard_mutation
BEFORE INSERT OR UPDATE OR DELETE ON public.video_asset_placements
FOR EACH ROW EXECUTE FUNCTION public.guard_video_asset_placement_mutation();

CREATE INDEX IF NOT EXISTS video_asset_placements_asset_id_idx
  ON public.video_asset_placements (asset_id);

CREATE TABLE IF NOT EXISTS public.video_replacement_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  placement_key TEXT NOT NULL,
  previous_asset_id UUID,
  new_asset_id UUID NOT NULL,
  previous_legacy_url TEXT,
  replaced_by TEXT NOT NULL,
  replaced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recovery_until TIMESTAMPTZ,
  outcome TEXT NOT NULL DEFAULT 'published'
    CHECK (outcome IN ('published', 'pending_deletion', 'retained_shared', 'restored', 'expired')),
  details JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS video_replacement_history_recovery_idx
  ON public.video_replacement_history (recovery_until)
  WHERE outcome = 'pending_deletion';

CREATE TABLE IF NOT EXISTS public.video_publish_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL,
  placement_key TEXT NOT NULL CHECK (placement_key IN (
    'homepage.hero',
    'about-us.hero',
    'residential-cleaning.hero',
    'airbnb-cleaning.hero',
    'commercial-cleaning.hero'
  )),
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('supabase_storage', 'r2')),
  destination_bucket TEXT NOT NULL,
  expected_objects JSONB NOT NULL CHECK (jsonb_typeof(expected_objects) = 'array'),
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'copying'
    CHECK (status IN ('copying', 'published', 'failed')),
  reconcile_after TIMESTAMPTZ NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS video_publish_intents_one_active_asset_idx
  ON public.video_publish_intents (asset_id)
  WHERE status = 'copying';

CREATE INDEX IF NOT EXISTS video_publish_intents_reconcile_idx
  ON public.video_publish_intents (reconcile_after)
  WHERE status IN ('copying', 'failed');

CREATE TABLE IF NOT EXISTS public.video_reconciliation_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  intent_id UUID NOT NULL REFERENCES public.video_publish_intents(id) ON DELETE RESTRICT,
  asset_id UUID NOT NULL,
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('supabase_storage', 'r2')),
  access_level TEXT NOT NULL CHECK (access_level = 'public'),
  bucket_name TEXT NOT NULL,
  object_key TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('published_webm', 'published_mp4', 'published_poster')),
  candidate_kind TEXT NOT NULL CHECK (candidate_kind IN ('recorded_unreferenced', 'unrecorded_partial')),
  size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes >= 0),
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'reference_verified', 'approved', 'deleting', 'failed', 'deleted')),
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  grace_until TIMESTAMPTZ NOT NULL,
  external_references_checked BOOLEAN NOT NULL DEFAULT FALSE,
  reference_verified_by TEXT,
  reference_verified_at TIMESTAMPTZ,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  deletion_lease_until TIMESTAMPTZ,
  deletion_lease_token UUID,
  last_error TEXT,
  deleted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS video_reconciliation_candidates_live_object_idx
  ON public.video_reconciliation_candidates (storage_provider, bucket_name, object_key)
  WHERE status <> 'deleted';

CREATE INDEX IF NOT EXISTS video_reconciliation_candidates_asset_id_idx
  ON public.video_reconciliation_candidates (asset_id);

CREATE INDEX IF NOT EXISTS video_reconciliation_candidates_review_idx
  ON public.video_reconciliation_candidates (status, grace_until);

CREATE UNIQUE INDEX IF NOT EXISTS video_reconciliation_one_deleting_per_asset_idx
  ON public.video_reconciliation_candidates (asset_id)
  WHERE status = 'deleting';

CREATE TABLE IF NOT EXISTS public.video_cleanup_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id UUID NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('dry_run', 'queued', 'running', 'failed', 'completed')),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  scheduled_at TIMESTAMPTZ NOT NULL,
  lease_until TIMESTAMPTZ,
  lease_token UUID,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.video_lifecycle_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asset_id UUID,
  related_asset_id UUID,
  placement_key TEXT,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.protect_legacy_video_asset()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.origin = 'legacy' OR OLD.legacy_protected THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Legacy-protected video assets cannot be deleted';
    END IF;
    IF NEW.origin IS DISTINCT FROM OLD.origin
       OR NEW.legacy_protected IS DISTINCT FROM OLD.legacy_protected
       OR NEW.lifecycle_state IS DISTINCT FROM OLD.lifecycle_state
       OR NEW.legacy_url IS DISTINCT FROM OLD.legacy_url THEN
      RAISE EXCEPTION 'Legacy-protected video assets cannot be converted or unprotected';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS video_assets_protect_legacy ON public.video_assets;
CREATE TRIGGER video_assets_protect_legacy
BEFORE UPDATE OR DELETE ON public.video_assets
FOR EACH ROW EXECUTE FUNCTION public.protect_legacy_video_asset();

CREATE OR REPLACE FUNCTION public.complete_video_processing_job(
  p_job_id UUID,
  p_asset_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.video_processing_jobs%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
BEGIN
  SELECT * INTO v_job
  FROM public.video_processing_jobs
  WHERE id = p_job_id AND asset_id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND OR v_job.status <> 'processing' THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_asset
  FROM public.video_assets
  WHERE id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_asset.origin <> 'uploaded'
     OR v_asset.legacy_protected
     OR v_asset.lifecycle_state <> 'processing' THEN
    RETURN FALSE;
  END IF;

  IF (
    SELECT COUNT(DISTINCT role)
    FROM public.video_asset_objects
    WHERE asset_id = p_asset_id
      AND role IN ('staging_webm', 'staging_mp4', 'staging_poster')
      AND access_level = 'private'
      AND storage_provider <> 'legacy'
      AND deletion_state = 'present'
  ) <> 3 THEN
    RAISE EXCEPTION 'All generated video outputs must be recorded before completing processing';
  END IF;

  UPDATE public.video_assets
  SET lifecycle_state = 'ready', updated_at = NOW()
  WHERE id = p_asset_id;

  UPDATE public.video_processing_jobs
  SET status = 'completed',
      stage = 'ready_for_preview',
      progress_percent = 100,
      completed_at = NOW(),
      heartbeat_at = NOW(),
      updated_at = NOW()
  WHERE id = p_job_id;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_video_processing_job(
  p_job_id UUID,
  p_asset_id UUID,
  p_error_code TEXT,
  p_error_message TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.video_processing_jobs%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
BEGIN
  SELECT * INTO v_job
  FROM public.video_processing_jobs
  WHERE id = p_job_id AND asset_id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND OR v_job.status <> 'processing' THEN
    RETURN FALSE;
  END IF;

  SELECT * INTO v_asset
  FROM public.video_assets
  WHERE id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_asset.origin <> 'uploaded'
     OR v_asset.legacy_protected
     OR v_asset.lifecycle_state <> 'processing' THEN
    RETURN FALSE;
  END IF;

  UPDATE public.video_processing_jobs
  SET status = 'failed',
      stage = 'failed',
      error_code = LEFT(COALESCE(p_error_code, 'worker_error'), 100),
      error_message = LEFT(COALESCE(p_error_message, 'Video processing failed.'), 1000),
      completed_at = NOW(),
      updated_at = NOW()
  WHERE id = p_job_id;

  UPDATE public.video_assets
  SET lifecycle_state = 'uploaded', updated_at = NOW()
  WHERE id = p_asset_id;

  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (
    p_asset_id,
    'processing_failed',
    'cloud-run-video-worker',
    jsonb_build_object(
      'job_id', p_job_id,
      'error_code', LEFT(COALESCE(p_error_code, 'worker_error'), 100),
      'message', LEFT(COALESCE(p_error_message, 'Video processing failed.'), 1000)
    )
  );

  RETURN TRUE;
END;
$$;

CREATE INDEX IF NOT EXISTS video_lifecycle_events_asset_created_idx
  ON public.video_lifecycle_events (asset_id, created_at DESC);

ALTER TABLE public.video_lifecycle_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_asset_objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_asset_placements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_replacement_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_publish_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_reconciliation_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_cleanup_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_lifecycle_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.video_lifecycle_settings FROM anon, authenticated;
REVOKE ALL ON public.video_assets FROM anon, authenticated;
REVOKE ALL ON public.video_asset_objects FROM anon, authenticated;
REVOKE ALL ON public.video_processing_jobs FROM anon, authenticated;
REVOKE ALL ON public.video_asset_placements FROM anon, authenticated;
REVOKE ALL ON public.video_replacement_history FROM anon, authenticated;
REVOKE ALL ON public.video_publish_intents FROM anon, authenticated;
REVOKE ALL ON public.video_reconciliation_candidates FROM anon, authenticated;
REVOKE ALL ON public.video_cleanup_jobs FROM anon, authenticated;
REVOKE ALL ON public.video_lifecycle_events FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_lifecycle_settings TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_assets TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_asset_objects TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_processing_jobs TO service_role;
REVOKE ALL ON public.video_asset_placements FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.video_asset_placements TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_replacement_history TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_publish_intents TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_reconciliation_candidates TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_cleanup_jobs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_lifecycle_events TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.video_lifecycle_events_id_seq TO service_role;

CREATE OR REPLACE FUNCTION public.begin_video_publish_intent(
  p_asset_id UUID,
  p_placement_key TEXT,
  p_expected_objects JSONB,
  p_destination_bucket TEXT,
  p_actor TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_asset public.video_assets%ROWTYPE;
  v_provider TEXT;
  v_intent_id UUID;
BEGIN
  IF p_expected_objects IS NULL OR jsonb_typeof(p_expected_objects) <> 'array' THEN
    RAISE EXCEPTION 'Publication intent objects must be a JSON array';
  END IF;

  IF p_placement_key IS NULL OR p_placement_key NOT IN (
    'homepage.hero',
    'about-us.hero',
    'residential-cleaning.hero',
    'airbnb-cleaning.hero',
    'commercial-cleaning.hero'
  ) OR p_destination_bucket IS NULL OR length(p_destination_bucket) = 0 THEN
    RAISE EXCEPTION 'Invalid video publication intent';
  END IF;

  IF jsonb_array_length(p_expected_objects) <> 3
     OR (SELECT COUNT(DISTINCT value->>'role') FROM jsonb_array_elements(p_expected_objects)) <> 3
     OR EXISTS (
       SELECT 1
       FROM jsonb_array_elements(p_expected_objects) AS item(value)
       WHERE item.value->>'role' NOT IN ('published_webm', 'published_mp4', 'published_poster')
          OR COALESCE(item.value->>'object_key', '') NOT LIKE 'published/' || p_asset_id::TEXT || '/%'
     )
     OR NOT (
       p_expected_objects @> '[{"role":"published_webm"}]'::JSONB
       AND p_expected_objects @> '[{"role":"published_mp4"}]'::JSONB
       AND p_expected_objects @> '[{"role":"published_poster"}]'::JSONB
     ) THEN
    RAISE EXCEPTION 'Publication intent must define exactly the three expected output objects';
  END IF;

  SELECT * INTO v_asset
  FROM public.video_assets
  WHERE id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND OR v_asset.origin <> 'uploaded' OR v_asset.legacy_protected
     OR v_asset.lifecycle_state <> 'ready' THEN
    RAISE EXCEPTION 'Video must be ready and non-legacy before publication';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_reconciliation_candidates
    WHERE asset_id = p_asset_id AND status <> 'deleted'
  ) THEN
    RAISE EXCEPTION 'Resolve existing reconciliation candidates before publishing this asset';
  END IF;

  SELECT MIN(storage_provider) INTO v_provider
  FROM public.video_asset_objects
  WHERE asset_id = p_asset_id
    AND role IN ('staging_webm', 'staging_mp4', 'staging_poster')
    AND access_level = 'private'
    AND storage_provider IN ('supabase_storage', 'r2')
    AND deletion_state = 'present';

  IF (
    SELECT COUNT(DISTINCT role)
    FROM public.video_asset_objects
    WHERE asset_id = p_asset_id
      AND role IN ('staging_webm', 'staging_mp4', 'staging_poster')
      AND access_level = 'private'
      AND storage_provider = v_provider
      AND deletion_state = 'present'
  ) <> 3 THEN
    RAISE EXCEPTION 'All private WebM, MP4, and poster outputs are required';
  END IF;

  INSERT INTO public.video_publish_intents (
    asset_id, placement_key, storage_provider, destination_bucket,
    expected_objects, requested_by, reconcile_after
  )
  VALUES (
    p_asset_id, p_placement_key, v_provider, p_destination_bucket,
    p_expected_objects, p_actor, NOW() + INTERVAL '24 hours'
  )
  RETURNING id INTO v_intent_id;

  UPDATE public.video_assets
  SET lifecycle_state = 'publishing', updated_at = NOW()
  WHERE id = p_asset_id;

  INSERT INTO public.video_lifecycle_events (asset_id, placement_key, event_type, actor, details)
  VALUES (
    p_asset_id, p_placement_key, 'video_publish_started', p_actor,
    jsonb_build_object('intent_id', v_intent_id)
  );
  RETURN v_intent_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.publish_video_asset(
  p_asset_id UUID,
  p_placement_key TEXT,
  p_actor TEXT,
  p_intent_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_asset_id UUID;
  v_old_state TEXT;
  v_new_state TEXT;
  v_old_legacy_url TEXT;
  v_old_recovery_until TIMESTAMPTZ;
  v_output_count INTEGER;
  v_replacement_outcome TEXT := 'published';
  v_intent public.video_publish_intents%ROWTYPE;
BEGIN
  IF p_placement_key NOT IN (
    'homepage.hero',
    'about-us.hero',
    'residential-cleaning.hero',
    'airbnb-cleaning.hero',
    'commercial-cleaning.hero'
  ) THEN
    RAISE EXCEPTION 'Unsupported video placement';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_placement_key, 0));
  SELECT asset_id INTO v_old_asset_id
  FROM public.video_asset_placements
  WHERE placement_key = p_placement_key
  FOR UPDATE;

  PERFORM 1
  FROM public.video_assets
  WHERE id = p_asset_id OR id = v_old_asset_id
  ORDER BY id
  FOR UPDATE;

  SELECT * INTO v_intent
  FROM public.video_publish_intents
  WHERE id = p_intent_id
    AND asset_id = p_asset_id
    AND placement_key = p_placement_key
  FOR UPDATE;

  IF NOT FOUND OR v_intent.status <> 'copying' THEN
    RAISE EXCEPTION 'Publication intent is not active';
  END IF;

  SELECT lifecycle_state INTO v_new_state
  FROM public.video_assets
  WHERE id = p_asset_id;

  IF v_new_state IS DISTINCT FROM 'publishing' THEN
    RAISE EXCEPTION 'Video must finish processing before it can be published';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_assets
    WHERE id = p_asset_id AND (legacy_protected OR origin <> 'uploaded')
  ) THEN
    RAISE EXCEPTION 'Legacy-protected videos cannot be published through this workflow';
  END IF;

  SELECT COUNT(DISTINCT role) INTO v_output_count
  FROM public.video_asset_objects
  WHERE asset_id = p_asset_id
    AND role IN ('published_webm', 'published_mp4', 'published_poster')
    AND storage_provider = v_intent.storage_provider
    AND access_level = 'public'
    AND deletion_state = 'present'
    AND public_url IS NOT NULL;

  IF v_output_count <> 3 THEN
    RAISE EXCEPTION 'Published WebM, MP4, and poster files are required';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_intent.expected_objects) AS expected(value)
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.video_asset_objects AS object
      WHERE object.asset_id = p_asset_id
        AND object.role = expected.value->>'role'
        AND object.storage_provider = v_intent.storage_provider
        AND object.access_level = 'public'
        AND object.bucket_name = v_intent.destination_bucket
        AND object.object_key = expected.value->>'object_key'
        AND object.deletion_state = 'present'
        AND object.public_url IS NOT NULL
    )
  ) THEN
    RAISE EXCEPTION 'Published object manifest does not match the publication intent';
  END IF;

  IF v_old_asset_id = p_asset_id THEN
    RETURN jsonb_build_object('asset_id', p_asset_id, 'placement_key', p_placement_key, 'unchanged', TRUE);
  END IF;

  INSERT INTO public.video_asset_placements (placement_key, asset_id, updated_by, updated_at)
  VALUES (p_placement_key, p_asset_id, p_actor, NOW())
  ON CONFLICT (placement_key)
  DO UPDATE SET asset_id = EXCLUDED.asset_id, updated_by = EXCLUDED.updated_by, updated_at = NOW();

  UPDATE public.video_assets
  SET lifecycle_state = 'published', delete_after = NULL, updated_at = NOW()
  WHERE id = p_asset_id;

  IF v_old_asset_id IS NOT NULL THEN
    SELECT lifecycle_state, legacy_url INTO v_old_state, v_old_legacy_url
    FROM public.video_assets
    WHERE id = v_old_asset_id;

    IF v_old_state = 'deleting' THEN
      RAISE EXCEPTION 'Previous video is already being deleted';
    END IF;

    IF v_old_state <> 'legacy_protected' AND NOT EXISTS (
      SELECT 1 FROM public.video_asset_placements WHERE asset_id = v_old_asset_id
    ) THEN
      v_old_recovery_until := NOW() + INTERVAL '24 hours';
      UPDATE public.video_assets
      SET lifecycle_state = 'pending_deletion', delete_after = v_old_recovery_until, updated_at = NOW()
      WHERE id = v_old_asset_id;
      v_replacement_outcome := 'pending_deletion';

      INSERT INTO public.video_cleanup_jobs (asset_id, status, scheduled_at)
      VALUES (v_old_asset_id, 'queued', v_old_recovery_until)
      ON CONFLICT (asset_id)
      DO UPDATE SET scheduled_at = EXCLUDED.scheduled_at, status = 'queued', updated_at = NOW();
    ELSIF v_old_state <> 'legacy_protected' THEN
      v_replacement_outcome := 'retained_shared';
    END IF;
  END IF;

  INSERT INTO public.video_replacement_history (
    placement_key, previous_asset_id, new_asset_id, previous_legacy_url,
    replaced_by, recovery_until, outcome
  )
  VALUES (
    p_placement_key, v_old_asset_id, p_asset_id, v_old_legacy_url,
    p_actor, v_old_recovery_until, v_replacement_outcome
  );

  INSERT INTO public.video_lifecycle_events (
    asset_id, related_asset_id, placement_key, event_type, actor, details
  )
  VALUES (
    p_asset_id, v_old_asset_id, p_placement_key, 'video_published', p_actor,
    jsonb_build_object('previous_state', v_old_state, 'recovery_until', v_old_recovery_until)
  );

  UPDATE public.video_publish_intents
  SET status = 'published', completed_at = NOW(), updated_at = NOW(), error_message = NULL
  WHERE id = p_intent_id;

  RETURN jsonb_build_object(
    'asset_id', p_asset_id,
    'previous_asset_id', v_old_asset_id,
    'placement_key', p_placement_key,
    'recovery_until', v_old_recovery_until,
    'outcome', v_replacement_outcome
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_video_publish_intent(
  p_intent_id UUID,
  p_error TEXT,
  p_actor TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent public.video_publish_intents%ROWTYPE;
  v_asset_id UUID;
BEGIN
  SELECT asset_id INTO v_asset_id
  FROM public.video_publish_intents WHERE id = p_intent_id;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  PERFORM 1 FROM public.video_assets WHERE id = v_asset_id FOR UPDATE;
  SELECT * INTO v_intent
  FROM public.video_publish_intents
  WHERE id = p_intent_id
  FOR UPDATE;
  IF NOT FOUND OR v_intent.status <> 'copying' THEN
    RETURN FALSE;
  END IF;

  UPDATE public.video_publish_intents
  SET status = 'failed',
      error_message = LEFT(COALESCE(p_error, 'Video publishing failed'), 1000),
      updated_at = NOW()
  WHERE id = p_intent_id;

  UPDATE public.video_assets
  SET lifecycle_state = 'ready', updated_at = NOW()
  WHERE id = v_intent.asset_id AND lifecycle_state = 'publishing';

  INSERT INTO public.video_lifecycle_events (
    asset_id, placement_key, event_type, actor, details
  )
  VALUES (
    v_intent.asset_id, v_intent.placement_key, 'video_publish_failed', p_actor,
    jsonb_build_object('intent_id', p_intent_id, 'error', LEFT(COALESCE(p_error, 'Video publishing failed'), 1000))
  );
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_video_reconciliation_candidate(
  p_intent_id UUID,
  p_role TEXT,
  p_size_bytes BIGINT,
  p_candidate_kind TEXT,
  p_actor TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_intent public.video_publish_intents%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
  v_object_key TEXT;
  v_recorded BOOLEAN;
  v_candidate_id UUID;
BEGIN
  SELECT asset_id INTO v_asset.id FROM public.video_publish_intents
  WHERE id = p_intent_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication intent not found'; END IF;

  SELECT * INTO v_asset FROM public.video_assets
  WHERE id = v_asset.id FOR UPDATE;
  SELECT * INTO v_intent FROM public.video_publish_intents
  WHERE id = p_intent_id FOR UPDATE;
  IF v_intent.status NOT IN ('copying', 'failed')
     OR v_intent.reconcile_after > NOW()
     OR p_role NOT IN ('published_webm', 'published_mp4', 'published_poster')
     OR p_candidate_kind NOT IN ('recorded_unreferenced', 'unrecorded_partial') THEN
    RAISE EXCEPTION 'Publication intent is not eligible for reconciliation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_publish_intents
    WHERE asset_id = v_asset.id AND id <> p_intent_id AND status = 'copying'
  ) THEN
    RETURN NULL;
  END IF;

  IF v_asset.id IS NULL OR v_asset.origin <> 'uploaded' OR v_asset.legacy_protected
     OR EXISTS (
       SELECT 1 FROM public.video_asset_placements WHERE asset_id = v_asset.id
     ) OR EXISTS (
       SELECT 1 FROM public.video_processing_jobs
       WHERE asset_id = v_asset.id AND status IN ('queued', 'processing')
     ) THEN
    RAISE EXCEPTION 'Asset is protected, referenced, or has active processing';
  END IF;

  IF v_intent.status = 'copying' THEN
    UPDATE public.video_publish_intents
    SET status = 'failed', error_message = 'Marked stale by reconciliation', updated_at = NOW()
    WHERE id = p_intent_id;
    UPDATE public.video_assets
    SET lifecycle_state = 'ready', updated_at = NOW()
    WHERE id = v_asset.id AND lifecycle_state = 'publishing';
  END IF;

  SELECT item.value->>'object_key' INTO v_object_key
  FROM jsonb_array_elements(v_intent.expected_objects) AS item(value)
  WHERE item.value->>'role' = p_role;
  IF v_object_key IS NULL THEN
    RAISE EXCEPTION 'Object is not part of this publication intent';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.video_asset_objects
    WHERE asset_id = v_asset.id AND role = p_role
      AND storage_provider = v_intent.storage_provider
      AND access_level = 'public'
      AND bucket_name = v_intent.destination_bucket
      AND object_key = v_object_key
  ) INTO v_recorded;
  IF (v_recorded AND p_candidate_kind <> 'recorded_unreferenced')
     OR (NOT v_recorded AND p_candidate_kind <> 'unrecorded_partial') THEN
    RAISE EXCEPTION 'Candidate classification does not match the recorded manifest';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.video_asset_placements AS placement
    JOIN public.video_asset_objects AS object ON object.asset_id = placement.asset_id
    WHERE object.storage_provider = v_intent.storage_provider
      AND object.access_level = 'public'
      AND object.bucket_name = v_intent.destination_bucket
      AND object.object_key = v_object_key
  ) THEN
    RAISE EXCEPTION 'Candidate object is referenced by a published placement';
  END IF;

  INSERT INTO public.video_reconciliation_candidates (
    intent_id, asset_id, storage_provider, access_level, bucket_name, object_key,
    role, candidate_kind, size_bytes, grace_until
  )
  VALUES (
    p_intent_id, v_asset.id, v_intent.storage_provider, 'public',
    v_intent.destination_bucket, v_object_key, p_role, p_candidate_kind,
    p_size_bytes, NOW() + INTERVAL '24 hours'
  )
  ON CONFLICT (storage_provider, bucket_name, object_key) WHERE status <> 'deleted' DO NOTHING;

  SELECT id INTO v_candidate_id
  FROM public.video_reconciliation_candidates
  WHERE storage_provider = v_intent.storage_provider
    AND bucket_name = v_intent.destination_bucket
    AND object_key = v_object_key
    AND status <> 'deleted'
  ORDER BY detected_at DESC
  LIMIT 1;

  IF NOT EXISTS (
    SELECT 1 FROM public.video_lifecycle_events
    WHERE event_type = 'video_reconciliation_candidate_detected'
      AND details->>'candidate_id' = v_candidate_id::TEXT
  ) THEN
    INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
    VALUES (
      v_asset.id, 'video_reconciliation_candidate_detected', p_actor,
      jsonb_build_object('candidate_id', v_candidate_id, 'intent_id', p_intent_id,
        'role', p_role, 'kind', p_candidate_kind, 'object_key', v_object_key)
    );
  END IF;
  RETURN v_candidate_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_video_reconciliation_candidate(
  p_candidate_id UUID,
  p_external_references_checked BOOLEAN,
  p_actor TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_candidate public.video_reconciliation_candidates%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
BEGIN
  SELECT asset_id INTO v_asset.id FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reconciliation candidate not found'; END IF;
  SELECT * INTO v_asset FROM public.video_assets WHERE id = v_asset.id FOR UPDATE;
  SELECT * INTO v_candidate FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id FOR UPDATE;

  IF v_candidate.status <> 'pending_review' OR NOT p_external_references_checked
     OR v_asset.origin <> 'uploaded' OR v_asset.legacy_protected
     OR EXISTS (SELECT 1 FROM public.video_asset_placements WHERE asset_id = v_asset.id)
     OR EXISTS (
       SELECT 1 FROM public.video_processing_jobs
       WHERE asset_id = v_asset.id AND status IN ('queued', 'processing')
     )
     OR EXISTS (
       SELECT 1 FROM public.video_publish_intents
       WHERE asset_id = v_asset.id AND status = 'copying'
     ) THEN
    RAISE EXCEPTION 'Candidate cannot be verified while it is protected, referenced, or active';
  END IF;

  UPDATE public.video_reconciliation_candidates
  SET status = 'reference_verified', external_references_checked = TRUE,
      reference_verified_by = p_actor, reference_verified_at = NOW(),
      updated_at = NOW()
  WHERE id = p_candidate_id;
  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (v_asset.id, 'video_reconciliation_references_verified', p_actor,
    jsonb_build_object('candidate_id', p_candidate_id, 'object_key', v_candidate.object_key));
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.approve_video_reconciliation_candidate(
  p_candidate_id UUID,
  p_actor TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_candidate public.video_reconciliation_candidates%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
BEGIN
  SELECT asset_id INTO v_asset.id FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reconciliation candidate not found'; END IF;
  SELECT * INTO v_asset FROM public.video_assets WHERE id = v_asset.id FOR UPDATE;
  SELECT * INTO v_candidate FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id FOR UPDATE;

  IF v_candidate.status <> 'reference_verified'
     OR NOT v_candidate.external_references_checked
     OR v_candidate.grace_until > NOW()
     OR v_asset.origin <> 'uploaded' OR v_asset.legacy_protected
     OR EXISTS (SELECT 1 FROM public.video_asset_placements WHERE asset_id = v_asset.id)
     OR EXISTS (
       SELECT 1 FROM public.video_processing_jobs
       WHERE asset_id = v_asset.id AND status IN ('queued', 'processing')
     )
     OR EXISTS (
       SELECT 1 FROM public.video_publish_intents
       WHERE asset_id = v_asset.id AND status = 'copying'
     ) THEN
    RAISE EXCEPTION 'Candidate is not eligible for deletion approval';
  END IF;

  UPDATE public.video_reconciliation_candidates
  SET status = 'approved', approved_by = p_actor, approved_at = NOW(), updated_at = NOW()
  WHERE id = p_candidate_id;
  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (v_asset.id, 'video_reconciliation_deletion_approved', p_actor,
    jsonb_build_object('candidate_id', p_candidate_id, 'object_key', v_candidate.object_key));
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_video_reconciliation_deletion(
  p_candidate_id UUID,
  p_actor TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_candidate public.video_reconciliation_candidates%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
  v_cleanup_enabled BOOLEAN;
  v_dry_run BOOLEAN;
  v_lease_token UUID := gen_random_uuid();
BEGIN
  SELECT cleanup_enabled, migration_dry_run INTO v_cleanup_enabled, v_dry_run
  FROM public.video_lifecycle_settings WHERE id = 1;
  IF NOT COALESCE(v_cleanup_enabled, FALSE) OR COALESCE(v_dry_run, TRUE) THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'cleanup_disabled');
  END IF;

  SELECT asset_id INTO v_asset.id FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('claimed', FALSE, 'reason', 'not_found'); END IF;
  SELECT * INTO v_asset FROM public.video_assets WHERE id = v_asset.id FOR UPDATE;
  SELECT * INTO v_candidate FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id FOR UPDATE;

  IF v_candidate.status NOT IN ('approved', 'failed', 'deleting')
     OR (v_candidate.status = 'deleting' AND v_candidate.deletion_lease_until > NOW())
     OR v_candidate.approved_at IS NULL
     OR NOT v_candidate.external_references_checked
     OR v_candidate.grace_until > NOW()
     OR v_asset.origin <> 'uploaded' OR v_asset.legacy_protected
     OR v_asset.lifecycle_state <> 'ready'
     OR EXISTS (SELECT 1 FROM public.video_asset_placements WHERE asset_id = v_asset.id)
     OR EXISTS (
       SELECT 1
       FROM public.video_asset_placements AS placement
       JOIN public.video_asset_objects AS object ON object.asset_id = placement.asset_id
       WHERE object.storage_provider = v_candidate.storage_provider
         AND object.access_level = 'public'
         AND object.bucket_name = v_candidate.bucket_name
         AND object.object_key = v_candidate.object_key
     )
     OR EXISTS (
       SELECT 1 FROM public.video_processing_jobs
       WHERE asset_id = v_asset.id AND status IN ('queued', 'processing')
     )
     OR EXISTS (
       SELECT 1 FROM public.video_publish_intents
       WHERE asset_id = v_asset.id AND status = 'copying'
     ) THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'candidate_not_eligible');
  END IF;

  UPDATE public.video_reconciliation_candidates
  SET status = 'deleting', deletion_lease_until = NOW() + INTERVAL '30 minutes',
      deletion_lease_token = v_lease_token, last_error = NULL, updated_at = NOW()
  WHERE id = p_candidate_id;
  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (v_asset.id, 'video_reconciliation_deletion_started', p_actor,
    jsonb_build_object('candidate_id', p_candidate_id, 'object_key', v_candidate.object_key));

  RETURN jsonb_build_object(
    'claimed', TRUE, 'lease_token', v_lease_token, 'storage_provider', v_candidate.storage_provider,
    'access_level', v_candidate.access_level, 'bucket_name', v_candidate.bucket_name,
    'object_key', v_candidate.object_key, 'asset_id', v_asset.id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_video_reconciliation_deletion(
  p_candidate_id UUID,
  p_lease_token UUID,
  p_actor TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_candidate public.video_reconciliation_candidates%ROWTYPE;
  v_asset public.video_assets%ROWTYPE;
BEGIN
  SELECT asset_id INTO v_asset.id FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reconciliation candidate not found'; END IF;
  SELECT * INTO v_asset FROM public.video_assets WHERE id = v_asset.id FOR UPDATE;
  SELECT * INTO v_candidate FROM public.video_reconciliation_candidates
  WHERE id = p_candidate_id FOR UPDATE;

  IF v_candidate.status <> 'deleting'
     OR v_candidate.deletion_lease_token IS DISTINCT FROM p_lease_token
     OR v_candidate.deletion_lease_until IS NULL
     OR v_candidate.deletion_lease_until <= NOW()
     OR EXISTS (SELECT 1 FROM public.video_asset_placements WHERE asset_id = v_asset.id)
     OR EXISTS (
       SELECT 1
       FROM public.video_asset_placements AS placement
       JOIN public.video_asset_objects AS object ON object.asset_id = placement.asset_id
       WHERE object.storage_provider = v_candidate.storage_provider
         AND object.access_level = 'public'
         AND object.bucket_name = v_candidate.bucket_name
         AND object.object_key = v_candidate.object_key
     )
     OR EXISTS (
       SELECT 1 FROM public.video_processing_jobs
       WHERE asset_id = v_asset.id AND status IN ('queued', 'processing')
     )
     OR EXISTS (
       SELECT 1 FROM public.video_publish_intents
       WHERE asset_id = v_asset.id AND status = 'copying'
     )
     OR v_asset.origin <> 'uploaded' OR v_asset.legacy_protected THEN
    RAISE EXCEPTION 'Reconciliation deletion lease or safety checks failed';
  END IF;

  UPDATE public.video_asset_objects
  SET deletion_state = 'deleted', last_deletion_error = NULL, deleted_at = NOW()
  WHERE asset_id = v_asset.id AND role = v_candidate.role
    AND storage_provider = v_candidate.storage_provider
    AND access_level = v_candidate.access_level
    AND bucket_name = v_candidate.bucket_name
    AND object_key = v_candidate.object_key;

  UPDATE public.video_reconciliation_candidates
  SET status = 'deleted', deleted_at = NOW(), deletion_lease_until = NULL,
      deletion_lease_token = NULL, last_error = NULL, updated_at = NOW()
  WHERE id = p_candidate_id;
  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (v_asset.id, 'video_reconciliation_object_deleted', p_actor,
    jsonb_build_object('candidate_id', p_candidate_id, 'object_key', v_candidate.object_key));
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_video_reconciliation_deletion(
  p_candidate_id UUID,
  p_lease_token UUID,
  p_error TEXT,
  p_actor TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_asset_id UUID;
BEGIN
  UPDATE public.video_reconciliation_candidates
  SET status = 'failed', last_error = LEFT(COALESCE(p_error, 'Storage deletion failed'), 1000),
      deletion_lease_until = NULL, deletion_lease_token = NULL, updated_at = NOW()
  WHERE id = p_candidate_id AND status = 'deleting'
    AND deletion_lease_token = p_lease_token
  RETURNING asset_id INTO v_asset_id;
  IF NOT FOUND THEN RETURN FALSE; END IF;
  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (v_asset_id, 'video_reconciliation_deletion_failed', p_actor,
    jsonb_build_object('candidate_id', p_candidate_id, 'error', LEFT(COALESCE(p_error, 'Storage deletion failed'), 1000)));
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_video_asset(
  p_asset_id UUID,
  p_placement_key TEXT,
  p_actor TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current_asset_id UUID;
  v_current_state TEXT;
  v_target_state TEXT;
  v_target_delete_after TIMESTAMPTZ;
  v_target_legacy BOOLEAN;
  v_output_count INTEGER;
  v_current_recovery_until TIMESTAMPTZ;
BEGIN
  IF p_placement_key NOT IN (
    'homepage.hero',
    'about-us.hero',
    'residential-cleaning.hero',
    'airbnb-cleaning.hero',
    'commercial-cleaning.hero'
  ) THEN
    RAISE EXCEPTION 'Unsupported video placement';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_placement_key, 0));
  SELECT asset_id INTO v_current_asset_id
  FROM public.video_asset_placements
  WHERE placement_key = p_placement_key
  FOR UPDATE;

  PERFORM 1
  FROM public.video_assets
  WHERE id = p_asset_id OR id = v_current_asset_id
  ORDER BY id
  FOR UPDATE;

  SELECT lifecycle_state, delete_after, legacy_protected
  INTO v_target_state, v_target_delete_after, v_target_legacy
  FROM public.video_assets
  WHERE id = p_asset_id;

  IF NOT FOUND
     OR v_target_state <> 'pending_deletion'
     OR v_target_delete_after IS NULL
     OR v_target_delete_after <= NOW()
     OR v_target_legacy THEN
    RAISE EXCEPTION 'Video is no longer available for recovery';
  END IF;

  SELECT COUNT(DISTINCT role) INTO v_output_count
  FROM public.video_asset_objects
  WHERE asset_id = p_asset_id
    AND role IN ('published_webm', 'published_mp4', 'published_poster')
    AND storage_provider IN ('supabase_storage', 'r2')
    AND access_level = 'public'
    AND deletion_state = 'present'
    AND public_url IS NOT NULL;

  IF v_output_count <> 3 THEN
    RAISE EXCEPTION 'Video files are not intact and cannot be restored';
  END IF;

  IF v_current_asset_id = p_asset_id THEN
    RAISE EXCEPTION 'Video is already active in this placement';
  END IF;

  UPDATE public.video_asset_placements
  SET asset_id = p_asset_id, updated_by = p_actor, updated_at = NOW()
  WHERE placement_key = p_placement_key;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Video placement is not registered';
  END IF;

  UPDATE public.video_assets
  SET lifecycle_state = 'published', delete_after = NULL, updated_at = NOW()
  WHERE id = p_asset_id;

  IF v_current_asset_id IS NOT NULL THEN
    SELECT lifecycle_state INTO v_current_state
    FROM public.video_assets
    WHERE id = v_current_asset_id;

    IF v_current_state <> 'legacy_protected' AND NOT EXISTS (
      SELECT 1 FROM public.video_asset_placements WHERE asset_id = v_current_asset_id
    ) THEN
      v_current_recovery_until := NOW() + INTERVAL '24 hours';
      UPDATE public.video_assets
      SET lifecycle_state = 'pending_deletion', delete_after = v_current_recovery_until, updated_at = NOW()
      WHERE id = v_current_asset_id;

      INSERT INTO public.video_cleanup_jobs (asset_id, status, scheduled_at)
      VALUES (v_current_asset_id, 'queued', v_current_recovery_until)
      ON CONFLICT (asset_id)
      DO UPDATE SET scheduled_at = EXCLUDED.scheduled_at, status = 'queued', updated_at = NOW();
    END IF;
  END IF;

  UPDATE public.video_replacement_history
  SET outcome = 'restored'
  WHERE id = (
    SELECT id FROM public.video_replacement_history
    WHERE placement_key = p_placement_key
      AND previous_asset_id = p_asset_id
      AND outcome = 'pending_deletion'
    ORDER BY replaced_at DESC
    LIMIT 1
  );

  INSERT INTO public.video_replacement_history (
    placement_key, previous_asset_id, new_asset_id, replaced_by,
    recovery_until, outcome, details
  )
  VALUES (
    p_placement_key, v_current_asset_id, p_asset_id, p_actor,
    v_current_recovery_until, 'restored',
    jsonb_build_object('restored_asset_id', p_asset_id)
  );

  INSERT INTO public.video_lifecycle_events (
    asset_id, related_asset_id, placement_key, event_type, actor, details
  )
  VALUES (
    p_asset_id, v_current_asset_id, p_placement_key, 'video_restored', p_actor,
    jsonb_build_object('recovery_until', v_target_delete_after)
  );

  RETURN jsonb_build_object(
    'asset_id', p_asset_id,
    'displaced_asset_id', v_current_asset_id,
    'placement_key', p_placement_key
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.begin_video_asset_cleanup(
  p_asset_id UUID,
  p_actor TEXT DEFAULT 'video-cleanup-worker'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_asset public.video_assets%ROWTYPE;
  v_cleanup_enabled BOOLEAN;
  v_dry_run BOOLEAN;
  v_active_job BOOLEAN;
  v_lease_token UUID := gen_random_uuid();
BEGIN
  SELECT cleanup_enabled, migration_dry_run
  INTO v_cleanup_enabled, v_dry_run
  FROM public.video_lifecycle_settings
  WHERE id = 1;

  IF NOT COALESCE(v_cleanup_enabled, FALSE) OR COALESCE(v_dry_run, TRUE) THEN
    RETURN jsonb_build_object('claimed', FALSE, 'dry_run', TRUE, 'reason', 'cleanup_disabled');
  END IF;

  SELECT * INTO v_asset
  FROM public.video_assets
  WHERE id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_asset.legacy_protected
     OR v_asset.origin <> 'uploaded'
     OR v_asset.lifecycle_state NOT IN ('pending_deletion', 'cleanup_failed', 'deleting')
     OR v_asset.delete_after IS NULL
     OR v_asset.delete_after > NOW() THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'asset_not_eligible');
  END IF;

  IF v_asset.lifecycle_state = 'deleting' AND EXISTS (
    SELECT 1 FROM public.video_cleanup_jobs
    WHERE asset_id = p_asset_id AND status = 'running' AND lease_until > NOW()
  ) THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'cleanup_lease_active');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_asset_placements WHERE asset_id = p_asset_id
  ) THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'asset_still_referenced');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.video_processing_jobs
    WHERE asset_id = p_asset_id AND status IN ('queued', 'processing')
  ) INTO v_active_job;

  IF v_active_job THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'processing_job_active');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_publish_intents
    WHERE asset_id = p_asset_id AND status = 'copying'
  ) THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'publication_intent_active');
  END IF;

  IF (
    SELECT COUNT(DISTINCT role)
    FROM public.video_asset_objects
    WHERE asset_id = p_asset_id
      AND role IN (
        'original',
        'staging_webm',
        'staging_mp4',
        'staging_poster',
        'published_webm',
        'published_mp4',
        'published_poster'
      )
      AND storage_provider <> 'legacy'
  ) <> 7 THEN
    RETURN jsonb_build_object('claimed', FALSE, 'reason', 'incomplete_object_manifest');
  END IF;

  UPDATE public.video_assets
  SET lifecycle_state = 'deleting', updated_at = NOW()
  WHERE id = p_asset_id;

  INSERT INTO public.video_cleanup_jobs (asset_id, status, scheduled_at, attempt_count, lease_until, lease_token)
  VALUES (p_asset_id, 'running', v_asset.delete_after, 1, NOW() + INTERVAL '30 minutes', v_lease_token)
  ON CONFLICT (asset_id)
  DO UPDATE SET
    status = 'running',
    attempt_count = public.video_cleanup_jobs.attempt_count + 1,
    lease_until = NOW() + INTERVAL '30 minutes',
    lease_token = EXCLUDED.lease_token,
    last_error = NULL,
    updated_at = NOW();

  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (p_asset_id, 'cleanup_started', p_actor, jsonb_build_object('delete_after', v_asset.delete_after));

  RETURN jsonb_build_object('claimed', TRUE, 'asset_id', p_asset_id, 'lease_token', v_lease_token);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_video_object_deletion(
  p_asset_id UUID,
  p_object_id UUID,
  p_lease_token UUID,
  p_error TEXT DEFAULT NULL,
  p_actor TEXT DEFAULT 'video-cleanup-worker'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.video_assets
    WHERE id = p_asset_id AND lifecycle_state = 'deleting'
    FOR UPDATE
  ) THEN
    RAISE EXCEPTION 'Asset is not in the deleting state';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.video_cleanup_jobs
    WHERE asset_id = p_asset_id AND status = 'running'
      AND lease_token = p_lease_token AND lease_until > NOW()
  ) THEN
    RAISE EXCEPTION 'Cleanup lease is no longer active';
  END IF;

  UPDATE public.video_asset_objects
  SET deletion_state = CASE WHEN p_error IS NULL THEN 'deleted' ELSE 'failed' END,
      last_deletion_error = p_error,
      deleted_at = CASE WHEN p_error IS NULL THEN NOW() ELSE NULL END
  WHERE id = p_object_id AND asset_id = p_asset_id
    AND storage_provider <> 'legacy';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Storage object does not belong to this asset';
  END IF;

  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (
    p_asset_id,
    CASE WHEN p_error IS NULL THEN 'storage_object_deleted' ELSE 'storage_object_delete_failed' END,
    p_actor,
    jsonb_build_object('object_id', p_object_id, 'error', p_error)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_video_asset_cleanup(
  p_asset_id UUID,
  p_lease_token UUID,
  p_error TEXT,
  p_actor TEXT DEFAULT 'video-cleanup-worker'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.video_assets
    WHERE id = p_asset_id AND lifecycle_state = 'deleting'
    FOR UPDATE
  ) THEN
    RAISE EXCEPTION 'Asset is not in the deleting state';
  END IF;

  UPDATE public.video_cleanup_jobs
  SET status = 'failed', last_error = p_error, lease_until = NULL,
      lease_token = NULL, updated_at = NOW()
  WHERE asset_id = p_asset_id AND status = 'running' AND lease_token = p_lease_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cleanup lease is no longer active'; END IF;

  UPDATE public.video_assets
  SET lifecycle_state = 'cleanup_failed', updated_at = NOW()
  WHERE id = p_asset_id AND lifecycle_state = 'deleting';
  IF NOT FOUND THEN RAISE EXCEPTION 'Asset is not in the deleting state'; END IF;

  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (p_asset_id, 'cleanup_failed', p_actor, jsonb_build_object('error', p_error));
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_video_asset_cleanup(
  p_asset_id UUID,
  p_lease_token UUID,
  p_actor TEXT DEFAULT 'video-cleanup-worker'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_asset public.video_assets%ROWTYPE;
  v_active_job BOOLEAN;
  v_object_manifest JSONB;
BEGIN
  SELECT * INTO v_asset
  FROM public.video_assets
  WHERE id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND OR v_asset.lifecycle_state <> 'deleting'
     OR v_asset.legacy_protected OR v_asset.origin <> 'uploaded' THEN
    RAISE EXCEPTION 'Asset is not eligible for final deletion';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.video_cleanup_jobs
    WHERE asset_id = p_asset_id AND status = 'running'
      AND lease_token = p_lease_token AND lease_until > NOW()
  ) THEN
    RAISE EXCEPTION 'Cleanup lease is no longer active';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_asset_placements WHERE asset_id = p_asset_id
  ) THEN
    RAISE EXCEPTION 'Asset became referenced during cleanup; metadata retained';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.video_processing_jobs
    WHERE asset_id = p_asset_id AND status IN ('queued', 'processing')
  ) INTO v_active_job;

  IF v_active_job THEN
    RAISE EXCEPTION 'Asset has an active processing job';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_publish_intents
    WHERE asset_id = p_asset_id AND status = 'copying'
  ) THEN
    RAISE EXCEPTION 'Asset has an active publication intent';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.video_asset_objects
    WHERE asset_id = p_asset_id AND storage_provider <> 'legacy' AND deletion_state <> 'deleted'
  ) THEN
    RAISE EXCEPTION 'Storage cleanup is incomplete; metadata retained';
  END IF;

  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('role', role, 'object_key', object_key, 'bucket', bucket_name)),
    '[]'::JSONB
  )
  INTO v_object_manifest
  FROM public.video_asset_objects
  WHERE asset_id = p_asset_id;

  INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
  VALUES (p_asset_id, 'asset_purged', p_actor, jsonb_build_object('objects', v_object_manifest));

  UPDATE public.video_cleanup_jobs
  SET status = 'completed', lease_until = NULL, lease_token = NULL,
      completed_at = NOW(), updated_at = NOW()
  WHERE asset_id = p_asset_id AND status IN ('running', 'failed', 'queued');

  DELETE FROM public.video_assets WHERE id = p_asset_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_published_video_placements()
RETURNS TABLE (
  placement_key TEXT,
  asset_id UUID,
  webm_url TEXT,
  mp4_url TEXT,
  poster_url TEXT
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    placement.placement_key,
    asset.id,
    webm.public_url,
    mp4.public_url,
    poster.public_url
  FROM public.video_asset_placements AS placement
  JOIN public.video_assets AS asset ON asset.id = placement.asset_id
  JOIN public.video_asset_objects AS webm
    ON webm.asset_id = asset.id AND webm.role = 'published_webm'
       AND webm.access_level = 'public'
       AND webm.deletion_state = 'present'
  JOIN public.video_asset_objects AS mp4
    ON mp4.asset_id = asset.id AND mp4.role = 'published_mp4'
       AND mp4.access_level = 'public'
       AND mp4.deletion_state = 'present'
  JOIN public.video_asset_objects AS poster
    ON poster.asset_id = asset.id AND poster.role = 'published_poster'
       AND poster.access_level = 'public'
       AND poster.deletion_state = 'present'
  WHERE asset.lifecycle_state = 'published'
    AND webm.public_url IS NOT NULL
    AND mp4.public_url IS NOT NULL
    AND poster.public_url IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.preview_due_video_cleanup()
RETURNS TABLE (asset_id UUID, delete_after TIMESTAMPTZ, blocking_reason TEXT)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    asset.id,
    asset.delete_after,
    CASE
      WHEN asset.legacy_protected OR asset.origin <> 'uploaded' THEN 'legacy_protected'
      WHEN EXISTS (
        SELECT 1 FROM public.video_asset_placements placement WHERE placement.asset_id = asset.id
      ) THEN 'still_referenced'
      WHEN EXISTS (
        SELECT 1 FROM public.video_processing_jobs job
        WHERE job.asset_id = asset.id AND job.status IN ('queued', 'processing')
      ) THEN 'processing_job_active'
      ELSE NULL
    END
  FROM public.video_assets asset
  WHERE asset.lifecycle_state IN ('pending_deletion', 'cleanup_failed')
    AND asset.delete_after <= NOW()
  ORDER BY asset.delete_after
  LIMIT 100;
$$;

REVOKE ALL ON FUNCTION public.begin_video_publish_intent(UUID, TEXT, JSONB, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.protect_legacy_video_asset() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_video_asset_placement_mutation() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.publish_video_asset(UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_video_publish_intent(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_video_reconciliation_candidate(UUID, TEXT, BIGINT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_video_reconciliation_candidate(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approve_video_reconciliation_candidate(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_video_reconciliation_deletion(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_video_reconciliation_deletion(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_video_reconciliation_deletion(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_video_asset(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_video_processing_job(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_video_processing_job(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_video_processing_job(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.begin_video_asset_cleanup(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_video_object_deletion(UUID, UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_video_asset_cleanup(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_video_asset_cleanup(UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_published_video_placements() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.preview_due_video_cleanup() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.begin_video_publish_intent(UUID, TEXT, JSONB, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.publish_video_asset(UUID, TEXT, TEXT, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_video_publish_intent(UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_video_reconciliation_candidate(UUID, TEXT, BIGINT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_video_reconciliation_candidate(UUID, BOOLEAN, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.approve_video_reconciliation_candidate(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_video_reconciliation_deletion(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_video_reconciliation_deletion(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_video_reconciliation_deletion(UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_video_asset(UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_video_processing_job(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_video_processing_job(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_video_processing_job(UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.begin_video_asset_cleanup(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_video_object_deletion(UUID, UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_video_asset_cleanup(UUID, UUID, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_video_asset_cleanup(UUID, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_published_video_placements() TO service_role;
GRANT EXECUTE ON FUNCTION public.preview_due_video_cleanup() TO service_role;

-- Dry-run inventory only: this points to existing media without copying, moving, overwriting, or deleting it.
INSERT INTO public.video_assets (
  id, display_name, lifecycle_state, origin, legacy_protected, legacy_url
)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'Existing site hero video (protected legacy asset)',
  'legacy_protected',
  'legacy',
  TRUE,
  '/videos/hero-bg-final.webm'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.video_asset_objects (
  asset_id, role, storage_provider, access_level, object_key, mime_type
)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'legacy_video',
  'legacy',
  'legacy',
  '/videos/hero-bg-final.webm',
  'video/webm'
)
ON CONFLICT (asset_id, role) DO NOTHING;

INSERT INTO public.video_asset_placements (placement_key, asset_id, updated_by)
VALUES
  ('homepage.hero', '00000000-0000-4000-8000-000000000001', 'migration-dry-run'),
  ('about-us.hero', '00000000-0000-4000-8000-000000000001', 'migration-dry-run'),
  ('residential-cleaning.hero', '00000000-0000-4000-8000-000000000001', 'migration-dry-run'),
  ('airbnb-cleaning.hero', '00000000-0000-4000-8000-000000000001', 'migration-dry-run'),
  ('commercial-cleaning.hero', '00000000-0000-4000-8000-000000000001', 'migration-dry-run')
ON CONFLICT (placement_key) DO NOTHING;

INSERT INTO public.video_lifecycle_events (asset_id, event_type, actor, details)
VALUES (
  '00000000-0000-4000-8000-000000000001',
  'legacy_reference_inventoried',
  'migration-dry-run',
  jsonb_build_object(
    'source_url', '/videos/hero-bg-final.webm',
    'placements', ARRAY[
      'homepage.hero',
      'about-us.hero',
      'residential-cleaning.hero',
      'airbnb-cleaning.hero',
      'commercial-cleaning.hero'
    ],
    'storage_changed', FALSE,
    'deletion_enabled', FALSE
  )
);

COMMIT;
