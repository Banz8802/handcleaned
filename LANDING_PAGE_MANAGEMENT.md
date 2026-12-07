# Landing Page Management

Landing pages are managed from **Admin CRM → Landing Pages**. Creating a page saves an unpublished draft; it does not create public content until an administrator explicitly publishes it. The editor supports rich text, services, pricing, testimonials, FAQs, service areas, and CTA sections, with reordering and a rendered preview.

## Database setup

The feature adds two tables: `public.landing_pages` and `public.landing_page_redirects`. Draft content is kept separate from the published snapshot, so saving a draft never changes the public page. Public database roles can read published snapshots and redirects only; writes are performed by authenticated server actions using the existing server-side service-role client.

Before using the feature in a deployment, review `supabase-landing-pages.sql` and run it in the SQL editor for the intended Supabase project. This change does not apply the migration or modify any Supabase database. The script is safe to rerun and does not drop existing application tables or page records.

No new environment variables are introduced. The feature uses the existing:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` for published public reads
- `SUPABASE_SERVICE_ROLE_KEY` for protected admin operations

Keep the service-role key server-only. Configure these in the new Vercel project as appropriate for the existing application.

## URLs, content, and SEO

Published pages render at `/{slug}` and appear in the sitemap only when the page is published and configured to allow indexing. Existing application and admin routes are reserved and cannot be used as landing-page slugs. Publishing a changed slug creates a permanent redirect from the previous published URL. Unpublishing removes the public snapshot and its redirects; deleting a page also removes its redirects.

Page copy is rendered as text rather than HTML. Structured data accepts a JSON object and is serialized safely as JSON-LD. The image fields accept a public image URL or an existing file from `public/images`; this feature does not upload media. Do not enter unverified prices or testimonials. The editor starts with empty content and publishes nothing automatically.

The SEO checklist reports missing fields and recommendations for title/description length, headings, image alt text, canonical URL, social image, focus keywords, and internal links. Recommendations do not replace editorial review. A page title, H1, SEO title, and meta description are required before publishing.
