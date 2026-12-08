import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, open, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { execFile as execFileCallback } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { getWorkerStorageProvider } from './storage.mjs';

const execFile = promisify(execFileCallback);
const MAX_REQUEST_BYTES = 16 * 1024;
const PLACEMENT_SECRET_HEADER = 'x-video-worker-secret';
const ALLOWED_MIME_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);

export class WorkerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'WorkerError';
    this.code = code;
  }
}

export function validateSignature(header, mimeType) {
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new WorkerError('unsupported_mime', 'Accepted formats are MP4, MOV, and WebM.');
  }
  if (mimeType === 'video/webm') {
    if (header.length < 4 || !header.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))) {
      throw new WorkerError('invalid_signature', 'File contents are not a valid WebM container.');
    }
    return 'webm';
  }
  if (header.length < 12 || header.toString('ascii', 4, 8) !== 'ftyp') {
    throw new WorkerError('invalid_signature', 'File contents are not a valid MP4 or MOV container.');
  }
  const brand = header.toString('ascii', 8, 12);
  if (mimeType === 'video/quicktime' && brand !== 'qt  ') {
    throw new WorkerError('mime_signature_mismatch', 'The selected MOV format does not match the file contents.');
  }
  if (mimeType === 'video/mp4' && brand === 'qt  ') {
    throw new WorkerError('mime_signature_mismatch', 'The selected MP4 format does not match the file contents.');
  }
  return brand === 'qt  ' ? 'quicktime' : 'mp4';
}

export function validateVideoMetadata(duration, width, height, settings) {
  if (!Number.isFinite(duration) || duration <= 0 || width <= 0 || height <= 0) {
    throw new WorkerError('metadata_invalid', 'The video metadata is incomplete or invalid.');
  }
  if (duration > Number(settings.max_duration_seconds)) {
    throw new WorkerError(
      'duration_limit',
      `Video exceeds the maximum duration of ${settings.max_duration_seconds} seconds.`
    );
  }
  if (width > Number(settings.max_width) || height > Number(settings.max_height)) {
    throw new WorkerError(
      'resolution_limit',
      `Video exceeds the maximum resolution of ${settings.max_width} × ${settings.max_height}.`
    );
  }
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new WorkerError('worker_configuration', `Worker configuration is missing ${name}.`);
  }
  return value;
}

let supabase;
function getSupabase() {
  if (!supabase) {
    supabase = createClient(
      requiredEnv('NEXT_PUBLIC_SUPABASE_URL'),
      requiredEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
    );
  }
  return supabase;
}

async function requireData(query, label) {
  const { data, error } = await query;
  if (error) throw new WorkerError('database_request_failed', `${label}: ${error.message}`);
  return data;
}

async function loadSettings() {
  const data = await requireData(
    getSupabase().from('video_lifecycle_settings')
      .select('max_upload_bytes,max_duration_seconds,max_width,max_height,accepted_mime_types,cleanup_enabled,migration_dry_run')
      .eq('id', 1)
      .single(),
    'Unable to load video lifecycle settings'
  );
  if (!data) throw new WorkerError('worker_configuration', 'Video lifecycle settings have not been installed.');
  return data;
}

async function addEvent(assetId, eventType, details) {
  await requireData(
    getSupabase().from('video_lifecycle_events').insert({
      asset_id: assetId,
      event_type: eventType,
      actor: 'cloud-run-video-worker',
      details,
    }),
    'Unable to write video audit event'
  );
}

async function updateJob(jobId, values) {
  await requireData(
    getSupabase().from('video_processing_jobs')
      .update({ ...values, updated_at: new Date().toISOString(), heartbeat_at: new Date().toISOString() })
      .eq('id', jobId),
    'Unable to update video processing status'
  );
}

async function claimJob(jobId) {
  const data = await requireData(
    getSupabase().rpc('claim_video_processing_job', { p_job_id: jobId }),
    'Unable to claim video processing job'
  );
  return data === true;
}

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function runFfmpeg(args, timeout) {
  try {
    await execFile('ffmpeg', args, { timeout, maxBuffer: 1024 * 1024 });
  } catch (error) {
    if (error.killed || error.code === 'ETIMEDOUT') {
      throw new WorkerError('processing_timeout', 'Video processing exceeded its time limit.');
    }
    console.error('FFmpeg process failed with exit code', error.code || error.status);
    throw new WorkerError('processing_failed', 'Video processing failed. Retry the upload or choose another file.');
  }
}

async function getProbeMetadata(path) {
  let output;
  try {
    ({ stdout: output } = await execFile(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration,format_name:stream=codec_type,width,height', '-of', 'json', path],
      { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 }
    ));
  } catch {
    throw new WorkerError('metadata_invalid', 'The selected file could not be probed as a valid video.');
  }
  const metadata = JSON.parse(output);
  const stream = metadata.streams?.find((item) => item.codec_type === 'video');
  if (!stream) throw new WorkerError('metadata_invalid', 'The selected file does not contain a video stream.');
  return {
    duration: Number(metadata.format?.duration || 0),
    width: Number(stream.width || 0),
    height: Number(stream.height || 0),
    format: String(metadata.format?.format_name || ''),
  };
}

function getStorageBucketName(provider, accessLevel) {
  if (provider === 'supabase_storage') {
    const name = accessLevel === 'private' ? 'VIDEO_PRIVATE_BUCKET' : 'VIDEO_PUBLIC_BUCKET';
    return process.env[name] || (accessLevel === 'private' ? 'video-originals' : 'video-published');
  }
  if (provider === 'r2') {
    return requiredEnv(accessLevel === 'private' ? 'R2_PRIVATE_BUCKET' : 'R2_PUBLIC_BUCKET');
  }
  throw new WorkerError('storage_provider_unsupported', `Unsupported video storage provider: ${provider}`);
}

async function storeOutput(assetId, role, key, mimeType, path, provider) {
  const bucket = getStorageBucketName(provider, 'private');
  const fileStats = await stat(path);
  const location = {
    storage_provider: provider,
    access_level: 'private',
    bucket_name: bucket,
    object_key: key,
  };
  await getWorkerStorageProvider(provider, getSupabase())
    .uploadFromFile(location, path, fileStats.size, mimeType, '0');
  await requireData(
    getSupabase().from('video_asset_objects').upsert({
      asset_id: assetId,
      role,
      storage_provider: provider,
      access_level: 'private',
      bucket_name: bucket,
      object_key: key,
      mime_type: mimeType,
      size_bytes: fileStats.size,
      sha256: await hashFile(path),
      deletion_state: 'present',
      deleted_at: null,
      last_deletion_error: null,
    }, { onConflict: 'asset_id,role' }),
    `Unable to record generated ${role} file`
  );
}

async function processVideo(payload) {
  const { assetId, jobId } = payload;
  if (!/^[0-9a-f-]{36}$/i.test(assetId || '') || !/^[0-9a-f-]{36}$/i.test(jobId || '')) {
    throw new WorkerError('invalid_task', 'Task has an invalid asset or job identifier.');
  }

  const job = await requireData(
    getSupabase().from('video_processing_jobs')
      .select('id,asset_id,status')
      .eq('id', jobId)
      .eq('asset_id', assetId)
      .single(),
    'Unable to load processing job'
  );
  if (!job) throw new WorkerError('job_not_found', 'Processing job was not found.');
  if (job.status === 'completed') return { status: 'already_completed' };
  if (!(await claimJob(jobId))) return { status: 'already_processing' };

  const asset = await requireData(
    getSupabase().from('video_assets')
      .select('id,lifecycle_state,legacy_protected,declared_mime_type,original_size_bytes')
      .eq('id', assetId)
      .single(),
    'Unable to load video asset'
  );
  if (!asset || asset.legacy_protected || asset.lifecycle_state !== 'processing') {
    throw new WorkerError('asset_not_processable', 'This video asset is not eligible for processing.');
  }

  const source = await requireData(
    getSupabase().from('video_asset_objects')
      .select('storage_provider,access_level,bucket_name,object_key,mime_type,size_bytes')
      .eq('asset_id', assetId)
      .eq('role', 'original')
      .single(),
    'Unable to load original video'
  );
  if (!source?.bucket_name || source.access_level !== 'private') {
    throw new WorkerError('source_not_found', 'Original private video file is missing.');
  }

  const settings = await loadSettings();
  const mimeType = source.mime_type || asset.declared_mime_type;
  if (!settings.accepted_mime_types.includes(mimeType)) {
    throw new WorkerError('unsupported_mime', 'Accepted formats are MP4, MOV, and WebM.');
  }
  const sourceLocation = {
    storage_provider: source.storage_provider,
    access_level: source.access_level,
    bucket_name: source.bucket_name,
    object_key: source.object_key,
  };
  const storage = getWorkerStorageProvider(source.storage_provider, getSupabase());
  const head = await storage.getMetadata(sourceLocation);
  if (!head) throw new WorkerError('source_not_found', 'Original private video file is missing.');
  const actualSize = Number(head.size || 0);
  if (actualSize !== Number(asset.original_size_bytes) || actualSize > Number(settings.max_upload_bytes)) {
    throw new WorkerError('file_size_invalid', 'Uploaded file size does not match the configured limit.');
  }
  if (head.contentType !== mimeType) {
    throw new WorkerError('mime_signature_mismatch', 'Uploaded MIME type does not match the declared format.');
  }

  const timeout = Number(process.env.VIDEO_FFMPEG_TIMEOUT_SECONDS || 1500);
  const progressTimer = setInterval(() => {
    void updateJob(jobId, { heartbeat_at: new Date().toISOString() })
      .catch((error) => console.error('Unable to refresh video worker lease:', error.message));
  }, 60_000);
  progressTimer.unref();
  const directory = await mkdtemp(join(tmpdir(), 'hc-video-'));
  try {
    await updateJob(jobId, { stage: 'downloading', progress_percent: 5, started_at: new Date().toISOString() });
    await addEvent(assetId, 'processing_started', { job_id: jobId });
    const sourcePath = join(directory, 'source');
    await storage.downloadToFile(sourceLocation, sourcePath);

    const sourceFile = await open(sourcePath, 'r');
    const header = Buffer.alloc(32);
    try {
      await sourceFile.read(header, 0, header.length, 0);
    } finally {
      await sourceFile.close();
    }
    const detectedContainer = validateSignature(header, mimeType);
    const { duration, width, height, format } = await getProbeMetadata(sourcePath);
    validateVideoMetadata(duration, width, height, settings);

    await requireData(
      getSupabase().from('video_assets').update({
        detected_mime_type: mimeType,
        original_size_bytes: actualSize,
        duration_ms: Math.round(duration * 1000),
        width,
        height,
        source_sha256: await hashFile(sourcePath),
        updated_at: new Date().toISOString(),
      }).eq('id', assetId),
      'Unable to save source video metadata'
    );
    await updateJob(jobId, { stage: 'encoding_webm', progress_percent: 15 });

    const webmPath = join(directory, 'video.webm');
    const mp4Path = join(directory, 'video.mp4');
    const posterPath = join(directory, 'poster.webp');
    await runFfmpeg([
      '-hide_banner', '-loglevel', 'error', '-y', '-i', sourcePath,
      '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libvpx-vp9', '-crf', '34',
      '-b:v', '0', '-deadline', 'good', '-cpu-used', '2',
      '-c:a', 'libopus', '-b:a', '96k', webmPath,
    ], timeout);
    await updateJob(jobId, { stage: 'encoding_mp4', progress_percent: 50 });
    await runFfmpeg([
      '-hide_banner', '-loglevel', 'error', '-y', '-i', sourcePath,
      '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium',
      '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      '-c:a', 'aac', '-b:a', '128k', mp4Path,
    ], timeout);
    await updateJob(jobId, { stage: 'generating_poster', progress_percent: 82 });
    await runFfmpeg([
      '-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.min(1, duration / 10)),
      '-i', sourcePath, '-frames:v', '1', '-vf', 'scale=min(1280\\,iw):-2',
      '-c:v', 'libwebp', '-quality', '82', posterPath,
    ], timeout);

    const stagingPrefix = `staging/${assetId}`;
    await storeOutput(assetId, 'staging_webm', `${stagingPrefix}/video.webm`, 'video/webm', webmPath, source.storage_provider);
    await storeOutput(assetId, 'staging_mp4', `${stagingPrefix}/video.mp4`, 'video/mp4', mp4Path, source.storage_provider);
    await storeOutput(assetId, 'staging_poster', `${stagingPrefix}/poster.webp`, 'image/webp', posterPath, source.storage_provider);

    const completed = await requireData(
      getSupabase().rpc('complete_video_processing_job', {
        p_job_id: jobId,
        p_asset_id: assetId,
      }),
      'Unable to complete video processing'
    );
    if (completed !== true) {
      throw new WorkerError('job_claim_lost', 'Video processing job is no longer active.');
    }
    await addEvent(assetId, 'processing_completed', {
      job_id: jobId,
      duration_ms: Math.round(duration * 1000),
      width,
      height,
      container: detectedContainer,
      format,
    });
    return { status: 'completed', assetId, jobId };
  } finally {
    clearInterval(progressTimer);
    await rm(directory, { recursive: true, force: true });
  }
}

async function markProcessingFailed(payload, error) {
  if (!payload?.jobId || !payload?.assetId) return;
  const failed = await requireData(
    getSupabase().rpc('fail_video_processing_job', {
      p_job_id: payload.jobId,
      p_asset_id: payload.assetId,
      p_error_code: error.code || 'worker_error',
      p_error_message: error.message || 'Video processing failed.',
    }),
    'Unable to record video processing failure'
  );
  if (failed !== true) {
    console.warn('Ignored failure for a video processing job that is no longer active.');
  }
}

async function cleanupAsset(assetId) {
  const { data: claim, error: claimError } = await getSupabase().rpc('begin_video_asset_cleanup', {
    p_asset_id: assetId,
    p_actor: 'cloud-run-video-worker',
  });
  if (claimError) throw new WorkerError('cleanup_claim_failed', claimError.message);
  if (!claim?.claimed) return claim || { claimed: false, reason: 'not_eligible' };
  const leaseToken = claim.lease_token;

  try {
    const objects = await requireData(
      getSupabase().from('video_asset_objects')
        .select('id,storage_provider,access_level,bucket_name,object_key,deletion_state')
        .eq('asset_id', assetId)
        .neq('storage_provider', 'legacy'),
      'Unable to load video cleanup manifest'
    );
    for (const object of objects || []) {
      if (object.deletion_state === 'deleted') continue;
      try {
        await getWorkerStorageProvider(object.storage_provider, getSupabase()).deleteObject({
          storage_provider: object.storage_provider,
          access_level: object.access_level,
          bucket_name: object.bucket_name,
          object_key: object.object_key,
        });
        const { error } = await getSupabase().rpc('record_video_object_deletion', {
          p_asset_id: assetId,
          p_object_id: object.id,
          p_lease_token: leaseToken,
          p_error: null,
          p_actor: 'cloud-run-video-worker',
        });
        if (error) throw new WorkerError('cleanup_record_failed', error.message);
      } catch (error) {
        const message = String(error.message || error).slice(0, 300);
        await getSupabase().rpc('record_video_object_deletion', {
          p_asset_id: assetId,
          p_object_id: object.id,
          p_lease_token: leaseToken,
          p_error: message,
          p_actor: 'cloud-run-video-worker',
        });
        throw error;
      }
    }

    const { error: finalizeError } = await getSupabase().rpc('finalize_video_asset_cleanup', {
      p_asset_id: assetId,
      p_lease_token: leaseToken,
      p_actor: 'cloud-run-video-worker',
    });
    if (finalizeError) throw new WorkerError('cleanup_finalize_failed', finalizeError.message);
    return { claimed: true, completed: true, assetId };
  } catch (error) {
    const { error: failError } = await getSupabase().rpc('fail_video_asset_cleanup', {
      p_asset_id: assetId,
      p_lease_token: leaseToken,
      p_error: String(error.message || error).slice(0, 500),
      p_actor: 'cloud-run-video-worker',
    });
    if (failError) console.error('Could not mark cleanup failure:', failError.message);
    throw error;
  }
}

async function runCleanup(payload) {
  const settings = await loadSettings();
  const { data: candidates, error } = await getSupabase().rpc('preview_due_video_cleanup');
  if (error) throw new WorkerError('cleanup_preview_failed', error.message);

  const cleanupEnabled = process.env.VIDEO_CLEANUP_ENABLED === 'true';
  if (!cleanupEnabled || !settings.cleanup_enabled || settings.migration_dry_run) {
    return {
      mode: 'dry-run',
      cleanupEnabled: cleanupEnabled && settings.cleanup_enabled,
      migrationDryRun: settings.migration_dry_run,
      candidates: candidates || [],
      deleted: 0,
    };
  }

  const targetAssetId = payload.assetId;
  const eligible = (candidates || []).filter((candidate) =>
    !candidate.blocking_reason && (!targetAssetId || candidate.asset_id === targetAssetId)
  );
  const completed = [];
  for (const candidate of eligible) {
    const result = await cleanupAsset(candidate.asset_id);
    if (result?.completed) completed.push(candidate.asset_id);
  }
  return { mode: 'enabled', candidates: eligible.length, deleted: completed.length };
}

async function reconcileFailedPublications() {
  const intents = await requireData(
    getSupabase().from('video_publish_intents')
      .select('id,asset_id,storage_provider,destination_bucket,expected_objects,status,reconcile_after')
      .in('status', ['copying', 'failed'])
      .lte('reconcile_after', new Date().toISOString())
      .order('reconcile_after', { ascending: true })
      .limit(100),
    'Unable to load stale publication intents'
  );
  const found = [];
  for (const intent of intents || []) {
    if (intent.status === 'copying') {
      const failed = await requireData(
        getSupabase().rpc('fail_video_publish_intent', {
          p_intent_id: intent.id,
          p_error: 'Publication intent expired before it could be finalized.',
          p_actor: 'cloud-run-video-worker',
        }),
        'Unable to mark stale publication intent failed'
      );
      if (failed !== true) continue;
    }

    const storage = getWorkerStorageProvider(intent.storage_provider, getSupabase());
    for (const expected of intent.expected_objects || []) {
      const location = {
        storage_provider: intent.storage_provider,
        access_level: 'public',
        bucket_name: intent.destination_bucket,
        object_key: expected.object_key,
      };
      const metadata = await storage.getMetadata(location);
      if (!metadata) continue;

      const existing = await requireData(
        getSupabase().from('video_asset_objects')
          .select('id')
          .eq('asset_id', intent.asset_id)
          .eq('role', expected.role)
          .eq('storage_provider', intent.storage_provider)
          .eq('access_level', 'public')
          .eq('bucket_name', intent.destination_bucket)
          .eq('object_key', expected.object_key)
          .maybeSingle(),
        'Unable to check recorded publication objects'
      );
      const candidateId = await requireData(
        getSupabase().rpc('record_video_reconciliation_candidate', {
          p_intent_id: intent.id,
          p_role: expected.role,
          p_size_bytes: metadata.size,
          p_candidate_kind: existing ? 'recorded_unreferenced' : 'unrecorded_partial',
          p_actor: 'cloud-run-video-worker',
        }),
        'Unable to record publication reconciliation candidate'
      );
      if (candidateId) found.push(candidateId);
    }
  }
  return { intents: (intents || []).length, candidates: found };
}

async function deleteReconciliationCandidate(candidateId) {
  if (!/^[0-9a-f-]{36}$/i.test(candidateId || '')) {
    throw new WorkerError('invalid_task', 'Task has an invalid reconciliation candidate identifier.');
  }
  const settings = await loadSettings();
  if (
    process.env.VIDEO_CLEANUP_ENABLED !== 'true' ||
    !settings.cleanup_enabled ||
    settings.migration_dry_run
  ) {
    return { claimed: false, reason: 'cleanup_disabled_or_dry_run' };
  }

  const claim = await requireData(
    getSupabase().rpc('claim_video_reconciliation_deletion', {
      p_candidate_id: candidateId,
      p_actor: 'cloud-run-video-worker',
    }),
    'Unable to claim reconciliation candidate'
  );
  if (!claim?.claimed) return claim || { claimed: false, reason: 'not_eligible' };

  try {
    const location = {
      storage_provider: claim.storage_provider,
      access_level: claim.access_level,
      bucket_name: claim.bucket_name,
      object_key: claim.object_key,
    };
    await getWorkerStorageProvider(claim.storage_provider, getSupabase()).deleteObject(location);
    const finished = await requireData(
      getSupabase().rpc('finish_video_reconciliation_deletion', {
        p_candidate_id: candidateId,
        p_lease_token: claim.lease_token,
        p_actor: 'cloud-run-video-worker',
      }),
      'Unable to finalize reconciliation deletion'
    );
    return { claimed: true, completed: finished === true, candidateId };
  } catch (error) {
    const message = String(error.message || error).slice(0, 1000);
    const { error: failError } = await getSupabase().rpc('fail_video_reconciliation_deletion', {
      p_candidate_id: candidateId,
      p_lease_token: claim.lease_token,
      p_error: message,
      p_actor: 'cloud-run-video-worker',
    });
    if (failError) console.error('Could not mark reconciliation deletion failure:', failError.message);
    throw error;
  }
}

function secretMatches(expected, provided) {
  if (!expected || !provided) return false;
  const expectedBytes = Buffer.from(expected);
  const providedBytes = Buffer.from(provided);
  return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

async function readJsonBody(request) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > MAX_REQUEST_BYTES) throw new WorkerError('request_too_large', 'Invalid task request size.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export async function handleTask(path, payload) {
  if (path === '/process') return processVideo(payload);
  if (path === '/cleanup') return runCleanup(payload);
  if (path === '/reconcile') return reconcileFailedPublications();
  if (path === '/reconcile-delete') return deleteReconciliationCandidate(payload.candidateId);
  throw new WorkerError('not_found', 'Not found.');
}

export function startServer(port = Number(process.env.PORT || 8080)) {
  const server = createServer(async (request, response) => {
    const expected = process.env.VIDEO_WORKER_SHARED_SECRET || '';
    const provided = request.headers[PLACEMENT_SECRET_HEADER];
    if (!secretMatches(expected, Array.isArray(provided) ? provided[0] : provided)) {
      response.writeHead(401, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }

    if (request.method !== 'POST' || !['/process', '/cleanup', '/reconcile', '/reconcile-delete'].includes(request.url || '')) {
      response.writeHead(404, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: 'Not found' }));
      return;
    }

    let payload;
    try {
      payload = await readJsonBody(request);
      const result = await handleTask(request.url, payload);
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(result));
    } catch (error) {
      if (error instanceof WorkerError && error.code === 'request_too_large') {
        response.writeHead(413, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ error: error.message }));
        return;
      }
      if (request.url === '/process' && error instanceof WorkerError) {
        try {
          await markProcessingFailed(payload, error);
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ status: 'failed', error: error.message, code: error.code }));
          return;
        } catch (failureError) {
          console.error('Failed to persist processing error:', failureError.message);
        }
      }
      console.error('Video worker request failed:', error.message);
      response.writeHead(500, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: 'Video worker failed. The task can be retried.' }));
    }
  });
  server.listen(port, '0.0.0.0');
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  startServer();
}
