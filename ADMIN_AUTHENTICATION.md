# Admin Authentication

## Password source

Supabase Auth is the single source of truth for the admin password. The login API verifies the configured admin email and password with Supabase Auth. The dashboard password-change flow verifies the current password and updates that same Supabase Auth user. Forgot-password requests and recovery links also use Supabase Auth.

The application does not store an admin password in its own database. Supabase Auth stores and verifies password hashes. `ADMIN_PASSWORD` is not used by the login flow; do not configure it as a replacement password.

## Vercel configuration

Use the same Supabase project that contains the existing administrator account. Configure these variables in the Vercel project:

- `NEXT_PUBLIC_SUPABASE_URL`
- Either `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `ADMIN_EMAIL` — the email address of the existing Supabase Auth administrator
- `ADMIN_SESSION_SECRET` — a dedicated random secret for signing admin session cookies
- `SUPABASE_SERVICE_ROLE_KEY` — required for server-side admin database operations; never expose it with a `NEXT_PUBLIC_` prefix

If `ADMIN_SESSION_SECRET` is absent, the existing session signer can fall back to `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, or `RESEND_API_KEY`; a dedicated session secret is recommended. Stripe and email variables are separately required for their corresponding application features.

For forgot-password links, configure the Supabase Auth site URL and redirect allowlist to include the deployed site's `/admin/reset-password` URL. If `NEXT_PUBLIC_SITE_URL` is configured, set it to the production site's origin.

## Preserve the existing password

Before deploying, verify that the existing admin user is present in the same Supabase Auth project and set `ADMIN_EMAIL` to that user's email. This code change does not create, modify, or reset the Supabase user or password. If the previous deployment relied only on an `ADMIN_PASSWORD` environment value and has no corresponding Supabase Auth user, there is no automatic password migration; create or recover the Auth user through Supabase using the approved existing credential without exposing it in application code.
