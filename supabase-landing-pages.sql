-- Landing page drafts and published snapshots.
-- Public readers only see published snapshots. Admin writes go through
-- server actions after the existing CRM admin session has been verified.

CREATE TABLE IF NOT EXISTS public.landing_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  draft_data JSONB NOT NULL CHECK (jsonb_typeof(draft_data) = 'object'),
  published_slug TEXT UNIQUE CHECK (
    published_slug IS NULL OR published_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  published_data JSONB CHECK (
    published_data IS NULL OR jsonb_typeof(published_data) = 'object'
  ),
  published_at TIMESTAMPTZ,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.landing_page_redirects (
  old_slug TEXT PRIMARY KEY CHECK (old_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  target_slug TEXT NOT NULL CHECK (target_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  page_id UUID NOT NULL REFERENCES public.landing_pages(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (old_slug <> target_slug)
);

CREATE INDEX IF NOT EXISTS landing_pages_published_slug_idx
  ON public.landing_pages (published_slug)
  WHERE published_data IS NOT NULL;

CREATE INDEX IF NOT EXISTS landing_page_redirects_target_idx
  ON public.landing_page_redirects (target_slug);

CREATE OR REPLACE FUNCTION public.ensure_landing_page_slug_unique()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('landing_page_slug_registry')::bigint);
  IF EXISTS (
    SELECT 1
      FROM public.landing_pages page
      WHERE page.id IS DISTINCT FROM NEW.id
        AND (
          page.slug = NEW.slug
          OR page.published_slug = NEW.slug
          OR (
            NEW.published_slug IS NOT NULL
            AND (page.slug = NEW.published_slug OR page.published_slug = NEW.published_slug)
          )
        )
  ) OR EXISTS (
    SELECT 1
      FROM public.landing_page_redirects redirect
      WHERE redirect.page_id IS DISTINCT FROM NEW.id
        AND (
          redirect.old_slug = NEW.slug
          OR (NEW.published_slug IS NOT NULL AND redirect.old_slug = NEW.published_slug)
        )
  ) THEN
    RAISE EXCEPTION 'Landing page slug is already in use'
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS landing_page_slug_unique ON public.landing_pages;
CREATE TRIGGER landing_page_slug_unique
  BEFORE INSERT OR UPDATE OF slug, published_slug ON public.landing_pages
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_landing_page_slug_unique();

CREATE OR REPLACE FUNCTION public.track_landing_page_slug_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.published_slug IS NOT NULL AND NEW.published_slug IS NULL THEN
    DELETE FROM public.landing_page_redirects
      WHERE page_id = NEW.id;
  END IF;
  IF OLD.published_slug IS NOT NULL
     AND NEW.published_slug IS NOT NULL
     AND OLD.published_slug <> NEW.published_slug THEN
    DELETE FROM public.landing_page_redirects
      WHERE old_slug = NEW.published_slug;
    UPDATE public.landing_page_redirects
      SET target_slug = NEW.published_slug
      WHERE page_id = NEW.id;
    INSERT INTO public.landing_page_redirects (old_slug, target_slug, page_id)
      VALUES (OLD.published_slug, NEW.published_slug, NEW.id)
      ON CONFLICT (old_slug) DO UPDATE
        SET target_slug = EXCLUDED.target_slug, page_id = EXCLUDED.page_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS landing_page_slug_change_redirect ON public.landing_pages;
CREATE TRIGGER landing_page_slug_change_redirect
  AFTER UPDATE OF published_slug ON public.landing_pages
  FOR EACH ROW
  WHEN (OLD.published_slug IS DISTINCT FROM NEW.published_slug)
  EXECUTE FUNCTION public.track_landing_page_slug_change();

REVOKE ALL ON FUNCTION public.track_landing_page_slug_change() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.track_landing_page_slug_change() TO service_role;
REVOKE ALL ON FUNCTION public.ensure_landing_page_slug_unique() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_landing_page_slug_unique() TO service_role;

ALTER TABLE public.landing_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.landing_page_redirects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published landing pages" ON public.landing_pages;
CREATE POLICY "Public can read published landing pages"
  ON public.landing_pages
  FOR SELECT
  TO anon, authenticated
  USING (published_data IS NOT NULL);

DROP POLICY IF EXISTS "No direct landing page writes" ON public.landing_pages;
CREATE POLICY "No direct landing page writes"
  ON public.landing_pages
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "Public can read landing page redirects" ON public.landing_page_redirects;
CREATE POLICY "Public can read landing page redirects"
  ON public.landing_page_redirects
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "No direct landing page redirect writes" ON public.landing_page_redirects;
CREATE POLICY "No direct landing page redirect writes"
  ON public.landing_page_redirects
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

REVOKE ALL ON public.landing_pages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.landing_page_redirects FROM PUBLIC, anon, authenticated;
GRANT SELECT (published_slug, published_data, published_at, updated_at)
  ON public.landing_pages TO anon, authenticated;
GRANT SELECT (old_slug, target_slug)
  ON public.landing_page_redirects TO anon, authenticated;
GRANT ALL ON TABLE public.landing_pages TO service_role;
GRANT ALL ON TABLE public.landing_page_redirects TO service_role;
