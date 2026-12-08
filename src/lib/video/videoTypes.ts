export const VIDEO_PLACEMENTS = [
  'homepage.hero',
  'about-us.hero',
  'residential-cleaning.hero',
  'airbnb-cleaning.hero',
  'commercial-cleaning.hero',
] as const;

export type VideoPlacement = (typeof VIDEO_PLACEMENTS)[number];

export type VideoStorageProviderName = 'supabase_storage' | 'r2';
export type VideoStorageAccessLevel = 'private' | 'public' | 'legacy';

export interface VideoObjectLocation {
  storage_provider: VideoStorageProviderName | 'legacy';
  access_level: VideoStorageAccessLevel;
  bucket_name: string;
  object_key: string;
}

export interface PublishedVideoSources {
  assetId: string;
  webmUrl: string;
  mp4Url: string;
  posterUrl: string;
}

export interface VideoLifecycleSettings {
  max_upload_bytes: number;
  max_duration_seconds: number;
  max_width: number;
  max_height: number;
  accepted_mime_types: string[];
  cleanup_enabled: boolean;
  migration_dry_run: boolean;
}

export interface VideoAssetObject {
  id: string;
  role: string;
  storage_provider: VideoStorageProviderName | 'legacy';
  access_level: VideoStorageAccessLevel;
  public_url: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  deletion_state: 'present' | 'deleted' | 'failed';
  last_deletion_error: string | null;
  preview_url: string | null;
}

export interface VideoProcessingJob {
  id: string;
  attempt: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  stage: string;
  progress_percent: number;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface VideoAssetRecord {
  id: string;
  display_name: string;
  lifecycle_state:
    | 'legacy_protected'
    | 'upload_pending'
    | 'upload_failed'
    | 'uploaded'
    | 'processing'
    | 'ready'
    | 'publishing'
    | 'published'
    | 'pending_deletion'
    | 'deleting'
    | 'cleanup_failed';
  origin: 'legacy' | 'uploaded';
  legacy_protected: boolean;
  legacy_url: string | null;
  declared_mime_type: string | null;
  original_size_bytes: number | null;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  delete_after: string | null;
  uploaded_by: string | null;
  uploaded_at: string | null;
  created_at: string;
  video_asset_objects: VideoAssetObject[];
  video_processing_jobs: VideoProcessingJob[];
}

export interface VideoLifecycleDashboard {
  settings: VideoLifecycleSettings;
  assets: VideoAssetRecord[];
  placements: Array<{
    placement_key: VideoPlacement;
    asset_id: string;
    updated_at: string;
  }>;
  cleanupJobs: Array<{
    id: string;
    asset_id: string;
    status: 'dry_run' | 'queued' | 'running' | 'failed' | 'completed';
    attempt_count: number;
    scheduled_at: string;
    last_error: string | null;
  }>;
  replacementHistory: Array<{
    id: string;
    placement_key: VideoPlacement;
    previous_asset_id: string | null;
    new_asset_id: string;
    replaced_at: string;
    recovery_until: string | null;
    outcome: string;
  }>;
  reconciliationCandidates: VideoReconciliationCandidate[];
}

export interface VideoReconciliationCandidate {
  id: string;
  asset_id: string;
  storage_provider: VideoStorageProviderName;
  access_level: 'public';
  bucket_name: string;
  object_key: string;
  role: 'published_webm' | 'published_mp4' | 'published_poster';
  candidate_kind: 'recorded_unreferenced' | 'unrecorded_partial';
  status: 'pending_review' | 'reference_verified' | 'approved' | 'deleting' | 'failed' | 'deleted';
  detected_at: string;
  grace_until: string;
  external_references_checked: boolean;
  approved_at: string | null;
  deletion_lease_until: string | null;
  last_error: string | null;
}
