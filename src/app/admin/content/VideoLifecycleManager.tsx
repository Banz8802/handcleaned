'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  VideoAssetRecord,
  VideoLifecycleDashboard,
  VideoPlacement,
} from '@/lib/video/videoTypes';
import { VIDEO_PLACEMENTS } from '@/lib/video/videoTypes';

const PLACEMENT_LABELS: Record<VideoPlacement, string> = {
  'homepage.hero': 'Homepage hero',
  'about-us.hero': 'About Us hero',
  'residential-cleaning.hero': 'Residential Cleaning hero',
  'airbnb-cleaning.hero': 'Airbnb Cleaning hero',
  'commercial-cleaning.hero': 'Commercial Cleaning hero',
};

const MIME_EXTENSIONS: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
};

interface VideoLifecycleManagerProps {
  enabled: boolean;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string | null | undefined): string {
  if (!value) return 'Not scheduled';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function latestJob(asset: VideoAssetRecord) {
  return [...asset.video_processing_jobs].sort((a, b) => b.attempt - a.attempt)[0];
}

async function requestJson(url: string, method = 'GET', body?: unknown) {
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof result.error === 'string' ? result.error : `Request failed (${response.status}).`);
  }
  return result;
}

function inspectVideoFile(
  file: File,
  settings: VideoLifecycleDashboard['settings']
): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const timeout = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read video metadata. Try a different MP4, MOV, or WebM file.'));
    }, 15000);

    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(url);
      if (video.duration > settings.max_duration_seconds) {
        reject(new Error(`Video exceeds the maximum duration of ${settings.max_duration_seconds} seconds.`));
        return;
      }
      if (video.videoWidth > settings.max_width || video.videoHeight > settings.max_height) {
        reject(new Error(`Video exceeds the maximum resolution of ${settings.max_width} × ${settings.max_height}.`));
        return;
      }
      if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration)) {
        reject(new Error('Video metadata is incomplete or invalid.'));
        return;
      }
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(url);
      reject(new Error('Could not read video metadata. Try a different MP4, MOV, or WebM file.'));
    };
    video.src = url;
  });
}

function outputFor(asset: VideoAssetRecord, role: string) {
  return asset.video_asset_objects.find((object) => object.role === role);
}

function AssetPreview({ asset }: { asset: VideoAssetRecord }) {
  const webm = outputFor(asset, 'staging_webm') || outputFor(asset, 'published_webm');
  const mp4 = outputFor(asset, 'staging_mp4') || outputFor(asset, 'published_mp4');
  const poster = outputFor(asset, 'staging_poster') || outputFor(asset, 'published_poster');
  if (!webm?.preview_url && !mp4?.preview_url) return null;

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {[
        { label: 'WebM (VP9)', source: webm },
        { label: 'MP4 (H.264)', source: mp4 },
      ].map(({ label, source }) => source?.preview_url && (
        <div key={label} className="rounded-xl border border-slate-200 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">{label}</span>
            <span className="text-xs text-slate-500">{formatBytes(source.size_bytes)}</span>
          </div>
          <video
            controls
            playsInline
            preload="metadata"
            poster={poster?.preview_url || undefined}
            src={source.preview_url}
            className="aspect-video w-full rounded-lg bg-slate-950 object-contain"
          />
        </div>
      ))}
    </div>
  );
}

export function VideoLifecycleManager({ enabled }: VideoLifecycleManagerProps) {
  const [dashboard, setDashboard] = useState<VideoLifecycleDashboard | null>(null);
  const [selectedPlacement, setSelectedPlacement] = useState<VideoPlacement>('homepage.hero');
  const [file, setFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [busyAsset, setBusyAsset] = useState<string | null>(null);
  const [reviewedCandidates, setReviewedCandidates] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(0);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    const result = await requestJson('/api/admin/videos');
    setDashboard(result as VideoLifecycleDashboard);
  }, [enabled]);

  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    updateTime();
    const timeInterval = window.setInterval(updateTime, 60_000);
    return () => window.clearInterval(timeInterval);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = async () => {
      try {
        await refresh();
      } catch (error) {
        if (active) {
          setMessage({
            type: 'error',
            text: error instanceof Error ? error.message : 'Unable to load video lifecycle status.',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const interval = window.setInterval(() => void load(), 5000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [enabled, refresh]);

  const placementsByAsset = useMemo(() => {
    const map = new Map<string, VideoPlacement[]>();
    for (const placement of dashboard?.placements || []) {
      const current = map.get(placement.asset_id) || [];
      current.push(placement.placement_key);
      map.set(placement.asset_id, current);
    }
    return map;
  }, [dashboard?.placements]);

  const acceptFile = async (selected: File | null) => {
    setMessage(null);
    setFile(null);
    if (!selected || !dashboard) return;

    const extension = MIME_EXTENSIONS[selected.type];
    if (!extension || !selected.name.toLowerCase().endsWith(extension)) {
      setMessage({ type: 'error', text: 'Accepted formats are MP4, MOV, and WebM.' });
      return;
    }
    if (!dashboard.settings.accepted_mime_types.includes(selected.type)) {
      setMessage({ type: 'error', text: 'This video format is not enabled in the upload settings.' });
      return;
    }
    if (selected.size > dashboard.settings.max_upload_bytes) {
      setMessage({
        type: 'error',
        text: `File exceeds the maximum upload size of ${Math.floor(dashboard.settings.max_upload_bytes / 1048576)} MB.`,
      });
      return;
    }
    try {
      await inspectVideoFile(selected, dashboard.settings);
      setFile(selected);
    } catch (error) {
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Video metadata validation failed.',
      });
    }
  };

  const upload = async () => {
    if (!file || !dashboard) return;
    setBusyAsset('upload');
    setMessage(null);
    try {
      const uploadDetails = await requestJson('/api/admin/videos', 'POST', {
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
      });
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', uploadDetails.uploadUrl);
        const formData = new FormData();
        formData.append('', file, file.name);
        formData.append('cacheControl', '3600');
        xhr.setRequestHeader('x-upsert', 'false');
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            setUploadProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Storage upload failed (${xhr.status}). Check the Supabase Storage upload configuration.`));
        };
        xhr.onerror = () => reject(new Error('Storage upload failed. Check the Supabase Storage upload configuration.'));
        xhr.onabort = () => reject(new Error('Storage upload was cancelled.'));
        xhr.send(formData);
      });
      await requestJson(`/api/admin/videos/${uploadDetails.assetId}/complete`, 'POST', {});
      setMessage({ type: 'success', text: 'Upload complete. Video processing has been queued.' });
      setFile(null);
      setUploadProgress(null);
      await refresh();
    } catch (error) {
      setMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Video upload failed.',
      });
      await refresh().catch(() => undefined);
    } finally {
      setBusyAsset(null);
      setUploadProgress(null);
    }
  };

  const runAction = async (
    assetId: string,
    action: 'publish' | 'restore' | 'retry' | 'retry-cleanup',
    body?: { placement: VideoPlacement }
  ) => {
    setBusyAsset(`${assetId}:${action}`);
    setMessage(null);
    try {
      await requestJson(`/api/admin/videos/${assetId}/${action}`, 'POST', body || {});
      setMessage({ type: 'success', text: action === 'publish' ? 'Video published successfully.' : 'Video action completed.' });
      await refresh();
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Video action failed.' });
      await refresh().catch(() => undefined);
    } finally {
      setBusyAsset(null);
    }
  };

  const runReconciliationAction = async (candidateId: string, action: 'verify' | 'approve' | 'delete') => {
    setBusyAsset(`candidate:${candidateId}`);
    setMessage(null);
    try {
      await requestJson(`/api/admin/videos/reconciliation/${candidateId}`, 'POST', { action });
      setReviewedCandidates((current) => ({ ...current, [candidateId]: false }));
      setMessage({
        type: 'success',
        text: action === 'delete'
          ? 'Approved orphan deletion has been queued.'
          : action === 'verify'
            ? 'Reference review recorded. Deletion remains blocked until the grace period expires.'
            : 'Candidate deletion approved and audited.',
      });
      await refresh();
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Reconciliation action failed.' });
      await refresh().catch(() => undefined);
    } finally {
      setBusyAsset(null);
    }
  };

  const scanReconciliationCandidates = async () => {
    setBusyAsset('reconcile-scan');
    setMessage(null);
    try {
      await requestJson('/api/admin/videos/reconcile', 'POST', {});
      setMessage({ type: 'success', text: 'Publication reconciliation scan queued. The scan records candidates only; it never deletes objects.' });
      await refresh();
    } catch (error) {
      setMessage({ type: 'error', text: error instanceof Error ? error.message : 'Reconciliation scan could not be queued.' });
    } finally {
      setBusyAsset(null);
    }
  };

  if (!enabled) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
        Automated video management is disabled on this deployment. The existing site videos remain active and protected.
      </section>
    );
  }

  if (loading && !dashboard) {
    return <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500">Loading video lifecycle status…</section>;
  }

  const assets = dashboard?.assets || [];
  const processing = assets.filter((asset) =>
    ['upload_pending', 'uploaded', 'processing', 'ready', 'publishing', 'upload_failed'].includes(asset.lifecycle_state)
  );
  const pendingDeletion = assets.filter((asset) => asset.lifecycle_state === 'pending_deletion');
  const cleanupFailures = assets.filter((asset) => asset.lifecycle_state === 'cleanup_failed');
  const failedCleanupIds = new Set((dashboard?.cleanupJobs || [])
    .filter((job) => job.status === 'failed')
    .map((job) => job.asset_id));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Managed Video Library</h2>
          <p className="mt-1 text-xs text-slate-500">Upload, preview, publish, restore, and review cleanup status for every hero placement.</p>
        </div>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
          {dashboard?.settings.migration_dry_run || !dashboard?.settings.cleanup_enabled
            ? 'Cleanup disabled · dry run'
            : 'Cleanup enabled'}
        </span>
      </div>

      <div className="space-y-6 p-6">
        {message && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-sm ${
              message.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {message.text}
          </div>
        )}

        {dashboard && (
          <>
            <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4">
              <p className="text-sm font-semibold text-slate-900">Upload requirements</p>
              <p className="mt-1 text-xs leading-5 text-slate-600">
                Maximum {Math.floor(dashboard.settings.max_upload_bytes / 1048576)} MB ·
                {' '}{dashboard.settings.max_duration_seconds} seconds ·
                {' '}{dashboard.settings.max_width} × {dashboard.settings.max_height}px · MP4, MOV, or WebM.
                Files are validated again by the processing worker.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <select
                  value={selectedPlacement}
                  onChange={(event) => setSelectedPlacement(event.target.value as VideoPlacement)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  aria-label="Placement to publish to"
                >
                  {VIDEO_PLACEMENTS.map((placement) => (
                    <option key={placement} value={placement}>{PLACEMENT_LABELS[placement]}</option>
                  ))}
                </select>
                <input
                  type="file"
                  accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
                  onChange={(event) => void acceptFile(event.target.files?.[0] || null)}
                  className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-semibold"
                  aria-label="Choose a video to upload"
                />
                <button
                  type="button"
                  onClick={() => void upload()}
                  disabled={!file || busyAsset === 'upload'}
                  className="rounded-lg bg-[#00AEEF] px-4 py-2 text-sm font-semibold text-white hover:bg-[#17739C] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busyAsset === 'upload' ? 'Uploading…' : 'Upload video'}
                </button>
              </div>
              {file && (
                <p className="mt-2 text-xs text-slate-600">
                  Ready: {file.name} ({formatBytes(file.size)})
                </p>
              )}
              {uploadProgress !== null && (
                <div className="mt-3" aria-label={`Upload progress ${uploadProgress}%`}>
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>Upload progress</span><span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full bg-[#00AEEF] transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Active videos</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {VIDEO_PLACEMENTS.map((placement) => {
                  const placementRow = dashboard.placements.find((item) => item.placement_key === placement);
                  const asset = assets.find((item) => item.id === placementRow?.asset_id);
                  return (
                    <div key={placement} className="rounded-xl border border-slate-200 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{PLACEMENT_LABELS[placement]}</p>
                      {asset ? (
                        <>
                          <p className="mt-1 truncate text-sm font-semibold text-slate-900">{asset.display_name}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {asset.legacy_protected ? 'Legacy-protected' : asset.lifecycle_state}
                            {placementsByAsset.get(asset.id)?.length
                              ? ` · used on ${placementsByAsset.get(asset.id)?.length} placement(s)`
                              : ''}
                          </p>
                          {asset.legacy_url && <code className="mt-2 block break-all text-[11px] text-slate-500">{asset.legacy_url}</code>}
                          {!asset.legacy_protected && <AssetPreview asset={asset} />}
                        </>
                      ) : (
                        <p className="mt-1 text-sm text-slate-500">No managed video is assigned.</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Processing and ready to publish ({processing.length})</h3>
              <div className="space-y-3">
                {processing.map((asset) => {
                  const job = latestJob(asset);
                  const busy = busyAsset?.startsWith(`${asset.id}:`) || busyAsset === 'upload';
                  return (
                    <div key={asset.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{asset.display_name}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {asset.lifecycle_state === 'ready'
                              ? 'Ready for preview and publishing'
                              : asset.lifecycle_state === 'publishing'
                                ? 'Publishing outputs and updating placement'
                              : job
                                ? `${job.stage.replaceAll('_', ' ')} · ${job.progress_percent}%`
                                : asset.lifecycle_state.replaceAll('_', ' ')}
                            {asset.original_size_bytes ? ` · original ${formatBytes(asset.original_size_bytes)}` : ''}
                            {asset.width && asset.height ? ` · ${asset.width} × ${asset.height}px` : ''}
                          </p>
                          {job?.error_message && <p className="mt-1 text-xs text-rose-700">{job.error_message}</p>}
                        </div>
                        {asset.lifecycle_state === 'ready' ? (
                          <button
                            type="button"
                            onClick={() => void runAction(asset.id, 'publish', { placement: selectedPlacement })}
                            disabled={Boolean(busy)}
                            className="shrink-0 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Publish to {PLACEMENT_LABELS[selectedPlacement]}
                          </button>
                        ) : job?.status === 'failed' && asset.lifecycle_state === 'uploaded' ? (
                          <button
                            type="button"
                            onClick={() => void runAction(asset.id, 'retry')}
                            disabled={Boolean(busy)}
                            className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Retry processing
                          </button>
                        ) : null}
                      </div>
                      <AssetPreview asset={asset} />
                    </div>
                  );
                })}
                {processing.length === 0 && <p className="text-xs text-slate-500">No uploads are processing or awaiting publication.</p>}
              </div>
            </div>

            <div>
              <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Publishing reconciliation ({dashboard.reconciliationCandidates.filter((candidate) => candidate.status !== 'deleted').length})
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Scans only record orphan candidates. Deletion requires reference review, a 24-hour grace period, and explicit approval.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void scanReconciliationCandidates()}
                  disabled={Boolean(busyAsset)}
                  className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {busyAsset === 'reconcile-scan' ? 'Scanning…' : 'Scan failed publications'}
                </button>
              </div>
              <div className="space-y-3">
                {dashboard.reconciliationCandidates.filter((candidate) => candidate.status !== 'deleted').map((candidate) => {
                  const isBusy = busyAsset === `candidate:${candidate.id}`;
                  const graceExpired = now > 0 && new Date(candidate.grace_until).getTime() <= now;
                  return (
                    <div key={candidate.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {candidate.role.replaceAll('_', ' ')} · {candidate.candidate_kind.replaceAll('_', ' ')}
                          </p>
                          <code className="mt-1 block break-all text-[11px] text-slate-600">
                            {candidate.storage_provider} / {candidate.bucket_name} / {candidate.object_key}
                          </code>
                          <p className="mt-1 text-xs text-slate-500">
                            Status: {candidate.status.replaceAll('_', ' ')} · Detected: {formatDate(candidate.detected_at)} · Eligible after: {formatDate(candidate.grace_until)}
                          </p>
                          {candidate.last_error && <p className="mt-1 text-xs text-rose-700">Last cleanup error: {candidate.last_error}</p>}
                        </div>
                        {candidate.status === 'approved' ||
                          (candidate.status === 'failed' && candidate.approved_at) ||
                          (candidate.status === 'deleting' && candidate.approved_at &&
                            (!candidate.deletion_lease_until || new Date(candidate.deletion_lease_until).getTime() <= now)) ? (
                          <button
                            type="button"
                            onClick={() => void runReconciliationAction(candidate.id, 'delete')}
                            disabled={Boolean(busyAsset) || !graceExpired}
                            className="shrink-0 rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-50"
                          >
                            {isBusy ? 'Queuing…' : candidate.status === 'approved' ? 'Delete approved orphan' : 'Retry approved deletion'}
                          </button>
                        ) : candidate.status === 'reference_verified' ? (
                          <button
                            type="button"
                            onClick={() => void runReconciliationAction(candidate.id, 'approve')}
                            disabled={Boolean(busyAsset) || !graceExpired}
                            className="shrink-0 rounded-lg border border-amber-300 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50"
                          >
                            {isBusy ? 'Saving…' : graceExpired ? 'Approve deletion' : 'Grace period active'}
                          </button>
                        ) : candidate.status === 'pending_review' ? (
                          <div className="shrink-0 space-y-2 sm:max-w-xs">
                            <label className="flex items-start gap-2 text-xs text-slate-600">
                              <input
                                type="checkbox"
                                checked={Boolean(reviewedCandidates[candidate.id])}
                                onChange={(event) => setReviewedCandidates((current) => ({
                                  ...current,
                                  [candidate.id]: event.target.checked,
                                }))}
                              />
                              I checked the CMS, site pages, and external references for this object.
                            </label>
                            <button
                              type="button"
                              onClick={() => void runReconciliationAction(candidate.id, 'verify')}
                              disabled={!reviewedCandidates[candidate.id] || Boolean(busyAsset)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {isBusy ? 'Saving…' : 'Record reference review'}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                {dashboard.reconciliationCandidates.every((candidate) => candidate.status === 'deleted') && (
                  <p className="text-xs text-slate-500">No reconciliation candidates need review.</p>
                )}
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Pending deletion ({pendingDeletion.length})</h3>
              <div className="space-y-3">
                {pendingDeletion.map((asset) => {
                  const previous = dashboard.replacementHistory.find(
                    (history) => history.previous_asset_id === asset.id && history.outcome === 'pending_deletion'
                  );
                  return (
                    <div key={asset.id} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{asset.display_name}</p>
                          <p className="mt-1 text-xs text-slate-600">Scheduled deletion: {formatDate(asset.delete_after)}</p>
                        </div>
                        {previous && (
                          <button
                            type="button"
                            onClick={() => void runAction(asset.id, 'restore', { placement: previous.placement_key })}
                            disabled={Boolean(busyAsset)}
                            className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                          >
                            Restore {PLACEMENT_LABELS[previous.placement_key]}
                          </button>
                        )}
                      </div>
                      <AssetPreview asset={asset} />
                    </div>
                  );
                })}
                {pendingDeletion.length === 0 && <p className="text-xs text-slate-500">No videos are pending deletion.</p>}
              </div>
            </div>

            <div>
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Failed cleanup operations ({cleanupFailures.length})</h3>
              <div className="space-y-2">
                {cleanupFailures.map((asset) => {
                  const job = dashboard.cleanupJobs.find((item) => item.asset_id === asset.id && item.status === 'failed');
                  return (
                    <div key={asset.id} className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{asset.display_name}</p>
                        <p className="mt-1 text-xs text-rose-800">{job?.last_error || 'Cleanup failed. Storage and database records have been retained.'}</p>
                      </div>
                      {failedCleanupIds.has(asset.id) && (
                        <button
                          type="button"
                          onClick={() => void runAction(asset.id, 'retry-cleanup')}
                          disabled={Boolean(busyAsset)}
                          className="rounded-lg border border-rose-300 bg-white px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Retry cleanup
                        </button>
                      )}
                    </div>
                  );
                })}
                {cleanupFailures.length === 0 && <p className="text-xs text-slate-500">No cleanup failures.</p>}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
