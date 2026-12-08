# Video worker deployment

The worker and lifecycle migration are not deployed. The migration has not been
applied, and cleanup remains disabled by default.

## Required services

- Apply `supabase/migrations/20261208224411_video_lifecycle.sql` only after the
  audited placement inventory has been reviewed. Its settings seed keeps
  `migration_dry_run = true` and `cleanup_enabled = false`.
- Create a private Supabase Storage bucket for originals and staging outputs,
  and a public bucket for published outputs. Set `VIDEO_STORAGE_PROVIDER` to
  `supabase_storage`; bucket names are configured with `VIDEO_PRIVATE_BUCKET`
  and `VIDEO_PUBLIC_BUCKET`.
- The CMS uses Supabase signed upload URLs and private signed preview URLs.
  Published outputs are delivered from the public bucket. Verify signed uploads
  from the exact admin origins; do not expose the service-role key to browsers.
- Deploy this container to Cloud Run with FFmpeg, private ingress, and
  unauthenticated access disabled. Grant the Cloud Tasks service account
  `roles/run.invoker`; configure Cloud Tasks to use OIDC and the matching
  `VIDEO_WORKER_SHARED_SECRET` header.
- Store the Supabase service-role key only in Cloud Run Secret Manager and the
  server-side Next.js environment. The worker selects each object's provider
  from its database metadata. Only Supabase Storage is implemented currently;
  adding R2 later requires a provider adapter and migration/runtime tests.
- Configure the Next.js server with the required Supabase, Cloud Tasks, and
  worker settings from `.env.example`. Set `VIDEO_LIFECYCLE_ENABLED=true` only
  after the migration and cloud services are ready.
- Configure a Cloud Tasks queue with a dispatch deadline that covers the
  worker's FFmpeg timeout (the default worker timeout is 25 minutes).

## Cleanup rollout gate

The reconciliation scan at `/reconcile` may be scheduled to record stale
publication objects as candidates; it never deletes them. Candidate deletion
requires an administrator to review all CMS, page, and external references,
wait for the 24-hour grace period, and explicitly approve the exact object.
Do not schedule `/cleanup` or enable candidate deletion until the placement
inventory has been explicitly approved. Cleanup only runs when all three gates
allow deletion:

1. `VIDEO_CLEANUP_ENABLED=true` in the worker environment.
2. `video_lifecycle_settings.cleanup_enabled=true` in Supabase.
3. `video_lifecycle_settings.migration_dry_run=false` in Supabase.

Keep all three gates closed until review and deployment approval. The migration
seeds `/videos/hero-bg-final.webm` and its five existing placements as
`legacy_protected`; they must remain so. Reconciliation candidates are never
automatically deleted; deletion is possible only through a separately approved
candidate task and the same three gates.

## Local checks

From the repository root:

```powershell
Set-Location workers\video-worker
npm test
node --check worker.mjs
```
