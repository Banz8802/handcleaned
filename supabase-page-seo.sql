-- Page-level SEO drafts and published snapshots.
-- Public readers can select published snapshots only. All writes are performed
-- by server actions after the existing CRM admin session has been verified.

CREATE TABLE IF NOT EXISTS public.page_seo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  page_slug TEXT NOT NULL UNIQUE CHECK (
    page_slug IN (
      'home',
      'residentialCleaning',
      'airbnbCleaning',
      'commercialCleaning',
      'linenHire',
      'booking',
      'aboutUs',
      'termsOfService'
    )
  ),
  page_name TEXT NOT NULL,
  page_url TEXT NOT NULL,
  seo_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  focus_keywords JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(focus_keywords) = 'array'),
  h1_heading TEXT NOT NULL DEFAULT '',
  h2_headings JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(h2_headings) = 'object'),
  canonical_url TEXT NOT NULL DEFAULT '',
  robots_index BOOLEAN NOT NULL DEFAULT TRUE,
  robots_follow BOOLEAN NOT NULL DEFAULT TRUE,
  og_title TEXT NOT NULL DEFAULT '',
  og_description TEXT NOT NULL DEFAULT '',
  og_image TEXT NOT NULL DEFAULT '',
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  published_data JSONB CHECK (published_data IS NULL OR jsonb_typeof(published_data) = 'object'),
  published_at TIMESTAMPTZ,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS page_seo_published_slug_idx
  ON public.page_seo (page_slug)
  WHERE is_published = TRUE;

ALTER TABLE public.page_seo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read published page SEO" ON public.page_seo;
CREATE POLICY "Public can read published page SEO"
  ON public.page_seo
  FOR SELECT
  TO anon, authenticated
  USING (is_published = TRUE AND published_data IS NOT NULL);

DROP POLICY IF EXISTS "No direct page SEO writes" ON public.page_seo;
CREATE POLICY "No direct page SEO writes"
  ON public.page_seo
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

REVOKE ALL ON public.page_seo FROM PUBLIC, anon, authenticated;
GRANT SELECT (page_slug, is_published, published_data)
  ON public.page_seo TO anon, authenticated;
GRANT ALL ON TABLE public.page_seo TO service_role;
