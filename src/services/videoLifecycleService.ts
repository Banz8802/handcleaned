import { randomUUID } from 'node:crypto';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import {
  copyVideoObject,
  createVideoDownloadUrl,
  createVideoUploadUrl,
  deleteVideoObject,
  getVideoBuckets,
  getVideoPublicUrl,
  getVideoObjectMetadata,
  isVideoStorageConfigured,
} from '@/lib/video/videoStorage';
import {
  VIDEO_PLACEMENTS,
  type PublishedVideoSources,
  type VideoObjectLocation,
  type VideoPlacement,
} from '@/lib/video/videoTypes';
import { enqueueVideoTask } from '@/lib/video/videoTaskQueue';

const STAGING_ROLES = ['staging_webm', 'staging_mp4', 'staging_poster'] as const;
const ACCEPTED_EXTENSIONS: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
};

function getAdminDatabase() {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error('Video lifecycle requires the server-side Supabase service role configuration.');
  }
  return client;
}

function throwDatabaseError(context: string, error: { message: string } | null): void {
  if (error) {
    throw new Error(`${context}: ${error.message}`);
  }
}

function requireRecord<T>(data: T | null, message: string): T {
  if (data === null) {
    throw new Error(message);
  }
  return data;
}

export function isVideoLifecycleEnabled(): boolean {
  return process.env.VIDEO_LIFECYCLE_ENABLED === 'true';
}

export async function getVideoLifecycleSettings() {
  const supabase = getAdminDatabase();
  const { data, error } = await supabase
    .from('video_lifecycle_settings')
    .select('max_upload_bytes,max_duration_seconds,max_width,max_height,accepted_mime_types,cleanup_enabled,migration_dry_run')
    .eq('id', 1)
    .single();
  throwDatabaseError('Unable to load video upload settings', error);
  return requireRecord(data, 'Video upload settings have not been installed.');
}

function safeDisplayName(value: string): string {
  return value
    .replace(/[\\/]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 120) || 'Uploaded video';
}

export async function createVideoUpload(
  input: { fileName: string; mimeType: string; size: number },
  actor: string
) {
  const settings = await getVideoLifecycleSettings();
  if (!Number.isSafeInteger(input.size) || input.size <= 0) {
    throw new Error('Choose a video file with a valid file size.');
  }
  if (input.size > Number(settings.max_upload_bytes)) {
    throw new Error(`File exceeds the maximum upload size of ${Math.floor(Number(settings.max_upload_bytes) / 1048576)} MB.`);
  }
  if (!settings.accepted_mime_types.includes(input.mimeType)) {
    throw new Error('Accepted video formats are MP4, MOV, and WebM.');
  }

  const extension = ACCEPTED_EXTENSIONS[input.mimeType];
  if (!extension || !input.fileName.toLowerCase().endsWith(extension)) {
    throw new Error(`The selected file extension does not match ${input.mimeType}.`);
  }

  const supabase = getAdminDatabase();
  const { provider, privateBucket } = getVideoBuckets();
  const assetId = randomUUID();
  const objectKey = `originals/${assetId}/source${extension}`;
  const displayName = safeDisplayName(input.fileName);
  const originalLocation: VideoObjectLocation = {
    storage_provider: provider,
    access_level: 'private',
    bucket_name: privateBucket,
    object_key: objectKey,
  };
  const uploadUrl = await createVideoUploadUrl(originalLocation);

  const { error: assetError } = await supabase.from('video_assets').insert({
    id: assetId,
    display_name: displayName,
    lifecycle_state: 'upload_pending',
    origin: 'uploaded',
    legacy_protected: false,
    declared_mime_type: input.mimeType,
    original_size_bytes: input.size,
    uploaded_by: actor,
  });
  throwDatabaseError('Unable to create video record', assetError);

  const { error: objectError } = await supabase.from('video_asset_objects').insert({
    asset_id: assetId,
    role: 'original',
    storage_provider: provider,
    access_level: 'private',
    bucket_name: privateBucket,
    object_key: objectKey,
    mime_type: input.mimeType,
    size_bytes: input.size,
  });

  if (objectError) {
    await supabase.from('video_assets').delete().eq('id', assetId);
    throw new Error(`Unable to create video storage record: ${objectError.message}`);
  }

  const { error: eventError } = await supabase.from('video_lifecycle_events').insert({
    asset_id: assetId,
    event_type: 'upload_initiated',
    actor,
    details: { file_name: displayName, declared_mime_type: input.mimeType, size_bytes: input.size },
  });
  throwDatabaseError('Unable to record video upload event', eventError);

  return { assetId, uploadUrl, expiresInSeconds: 7200 };
}

async function getAssetAndOriginal(assetId: string, actor: string) {
  const supabase = getAdminDatabase();
  const { data: asset, error: assetError } = await supabase
    .from('video_assets')
    .select('id,lifecycle_state,origin,legacy_protected,declared_mime_type,original_size_bytes,uploaded_by')
    .eq('id', assetId)
    .single();
  throwDatabaseError('Unable to load video record', assetError);
  const assetRecord = requireRecord(asset, 'Video record was not found.');

  if (
    assetRecord.origin !== 'uploaded' ||
    assetRecord.legacy_protected ||
    (assetRecord.uploaded_by && assetRecord.uploaded_by !== actor)
  ) {
    throw new Error('This video is not available for the current administrator.');
  }

  const { data: original, error: objectError } = await supabase
    .from('video_asset_objects')
    .select('id,storage_provider,access_level,bucket_name,object_key,mime_type')
    .eq('asset_id', assetId)
    .eq('role', 'original')
    .single();
  throwDatabaseError('Unable to load original video storage record', objectError);
  const originalRecord = requireRecord(original, 'Original video storage record was not found.');

  return { supabase, asset: assetRecord, original: originalRecord };
}

export async function completeVideoUpload(assetId: string, actor: string) {
  const { supabase, asset, original } = await getAssetAndOriginal(assetId, actor);
  if (!['upload_pending', 'uploaded'].includes(asset.lifecycle_state)) {
    throw new Error('This upload is not waiting for completion.');
  }
  if (!original.bucket_name) {
    throw new Error('Original video storage is not configured correctly.');
  }

  const originalLocation: VideoObjectLocation = {
    storage_provider: original.storage_provider,
    access_level: original.access_level,
    bucket_name: original.bucket_name,
    object_key: original.object_key,
  };
  const head = await getVideoObjectMetadata(originalLocation);
  if (!head) throw new Error('Uploaded original video file was not found in private storage.');
  const actualSize = Number(head.ContentLength || 0);
  const settings = await getVideoLifecycleSettings();
  if (actualSize !== Number(asset.original_size_bytes) || actualSize > Number(settings.max_upload_bytes)) {
    await deleteVideoObject(originalLocation);
    await supabase.from('video_asset_objects')
      .update({ deletion_state: 'deleted', last_deletion_error: null, deleted_at: new Date().toISOString() })
      .eq('id', original.id);
    await supabase.from('video_assets')
      .update({ lifecycle_state: 'upload_failed', updated_at: new Date().toISOString() })
      .eq('id', assetId);
    await supabase.from('video_lifecycle_events').insert({
      asset_id: assetId,
      event_type: 'upload_rejected',
      actor,
      details: { reason: 'uploaded_size_mismatch', expected_size: asset.original_size_bytes, actual_size: actualSize },
    });
    throw new Error(`Uploaded file size does not match the permitted size of ${Math.floor(Number(settings.max_upload_bytes) / 1048576)} MB.`);
  }
  if (head.ContentType !== asset.declared_mime_type) {
    throw new Error('Uploaded file MIME type does not match the selected format.');
  }

  const now = new Date().toISOString();
  const { error: objectError } = await supabase.from('video_asset_objects')
    .update({ size_bytes: actualSize, deletion_state: 'present' })
    .eq('id', original.id);
  throwDatabaseError('Unable to verify uploaded file metadata', objectError);

  const { error: assetError } = await supabase.from('video_assets')
    .update({ lifecycle_state: 'uploaded', uploaded_at: now, updated_at: now })
    .eq('id', assetId);
  throwDatabaseError('Unable to update uploaded video', assetError);

  const { data: previousJobs, error: jobsError } = await supabase
    .from('video_processing_jobs')
    .select('attempt')
    .eq('asset_id', assetId)
    .order('attempt', { ascending: false })
    .limit(1);
  throwDatabaseError('Unable to check video processing attempts', jobsError);

  const attempt = (previousJobs?.[0]?.attempt || 0) + 1;
  const { data: job, error: jobError } = await supabase
    .from('video_processing_jobs')
    .insert({ asset_id: assetId, attempt, status: 'queued', stage: 'queued' })
    .select('id')
    .single();
  throwDatabaseError('Unable to queue video processing', jobError);
  const processingJob = requireRecord(job, 'Video processing job was not created.');

  try {
    const taskName = await enqueueVideoTask({ kind: 'process', assetId, jobId: processingJob.id });
    const { error: updateError } = await supabase.from('video_processing_jobs')
      .update({ task_name: taskName, updated_at: now })
      .eq('id', processingJob.id);
    throwDatabaseError('Unable to store processing task identifier', updateError);
  } catch (error) {
    await supabase.from('video_processing_jobs').update({
      status: 'failed',
      stage: 'queue_failed',
      error_code: 'queue_unavailable',
      error_message: error instanceof Error ? error.message : 'Task queue unavailable.',
      updated_at: new Date().toISOString(),
    }).eq('id', processingJob.id);
    await supabase.from('video_lifecycle_events').insert({
      asset_id: assetId,
      event_type: 'processing_queue_failed',
      actor,
      details: { job_id: processingJob.id },
    });
    throw new Error('Upload saved, but processing could not be queued. Retry processing from the CMS.');
  }

  const { error: eventError } = await supabase.from('video_lifecycle_events').insert({
    asset_id: assetId,
    event_type: 'processing_queued',
    actor,
    details: { job_id: processingJob.id, attempt },
  });
  throwDatabaseError('Unable to record processing event', eventError);
  return { assetId, jobId: processingJob.id };
}

export async function retryVideoProcessing(assetId: string, actor: string) {
  const { supabase, asset } = await getAssetAndOriginal(assetId, actor);
  if (asset.lifecycle_state !== 'uploaded') {
    throw new Error('Only a validated upload can be retried.');
  }

  const { data: lastJobs, error: jobsError } = await supabase
    .from('video_processing_jobs')
    .select('attempt,status')
    .eq('asset_id', assetId)
    .order('attempt', { ascending: false })
    .limit(1);
  throwDatabaseError('Unable to check video processing status', jobsError);
  if (lastJobs?.[0] && ['queued', 'processing'].includes(lastJobs[0].status)) {
    throw new Error('Video processing is already active.');
  }

  const attempt = (lastJobs?.[0]?.attempt || 0) + 1;
  const { data: job, error: jobError } = await supabase
    .from('video_processing_jobs')
    .insert({ asset_id: assetId, attempt, status: 'queued', stage: 'queued' })
    .select('id')
    .single();
  throwDatabaseError('Unable to retry video processing', jobError);
  const processingJob = requireRecord(job, 'Video processing retry could not be created.');

  const { error: assetUpdateError } = await supabase.from('video_assets')
    .update({ lifecycle_state: 'uploaded', updated_at: new Date().toISOString() })
    .eq('id', assetId);
  throwDatabaseError('Unable to prepare video processing retry', assetUpdateError);

  let taskName: string;
  try {
    taskName = await enqueueVideoTask({ kind: 'process', assetId, jobId: processingJob.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Task queue unavailable.';
    const { error: updateError } = await supabase.from('video_processing_jobs')
      .update({
        status: 'failed',
        stage: 'queue_failed',
        error_code: 'queue_unavailable',
        error_message: message,
        updated_at: new Date().toISOString(),
      })
      .eq('id', processingJob.id);
    throwDatabaseError('Unable to record processing queue failure', updateError);
    const { error: eventError } = await supabase.from('video_lifecycle_events').insert({
      asset_id: assetId,
      event_type: 'processing_queue_failed',
      actor,
      details: { job_id: processingJob.id },
    });
    throwDatabaseError('Unable to record processing queue failure event', eventError);
    throw new Error('Video processing could not be queued. Retry processing from the CMS.');
  }
  const { error: updateError } = await supabase.from('video_processing_jobs')
    .update({ task_name: taskName, updated_at: new Date().toISOString() })
    .eq('id', processingJob.id);
  throwDatabaseError('Unable to store retry task identifier', updateError);
  const { error: eventError } = await supabase.from('video_lifecycle_events').insert({
    asset_id: assetId,
    event_type: 'processing_retried',
    actor,
    details: { job_id: processingJob.id, attempt },
  });
  throwDatabaseError('Unable to record processing retry event', eventError);
  return { assetId, jobId: processingJob.id };
}

export async function publishVideoAsset(assetId: string, placement: VideoPlacement, actor: string) {
  if (!VIDEO_PLACEMENTS.includes(placement)) {
    throw new Error('Unsupported video placement.');
  }
  const supabase = getAdminDatabase();
  const { data: asset, error: assetError } = await supabase
    .from('video_assets')
    .select('id,lifecycle_state,origin,legacy_protected')
    .eq('id', assetId)
    .single();
  throwDatabaseError('Unable to load video for publishing', assetError);
  const assetRecord = requireRecord(asset, 'Video asset was not found.');
  if (assetRecord.lifecycle_state !== 'ready' || assetRecord.origin !== 'uploaded' || assetRecord.legacy_protected) {
    throw new Error('Only successfully processed new videos can be published.');
  }

  const { data: objects, error: objectsError } = await supabase
    .from('video_asset_objects')
    .select('role,storage_provider,access_level,object_key,bucket_name,mime_type,size_bytes,deletion_state')
    .eq('asset_id', assetId)
    .in('role', [...STAGING_ROLES]);
  throwDatabaseError('Unable to load processed video outputs', objectsError);

  const objectByRole = new Map((objects || []).map((object) => [object.role, object]));
  const outputRequirements = [
    { source: 'staging_webm', role: 'published_webm', mime: 'video/webm', file: 'video.webm' },
    { source: 'staging_mp4', role: 'published_mp4', mime: 'video/mp4', file: 'video.mp4' },
    { source: 'staging_poster', role: 'published_poster', mime: 'image/webp', file: 'poster.webp' },
  ] as const;

  if (outputRequirements.some(({ source }) => !objectByRole.has(source))) {
    throw new Error('WebM, MP4, and poster outputs are required before publishing.');
  }

  const provider = objectByRole.get('staging_webm')?.storage_provider;
  if (!provider || outputRequirements.some(({ source }) => objectByRole.get(source)?.storage_provider !== provider)) {
    throw new Error('All processed video outputs must use the same storage provider.');
  }
  const { publicBucket } = getVideoBuckets(provider);
  if (!publicBucket) throw new Error(`Public storage bucket is not configured for ${provider}.`);
  const expectedObjects = outputRequirements.map(({ role, file }) => ({
    role,
    object_key: `published/${assetId}/${file}`,
  }));
  const { data: intentId, error: intentError } = await supabase.rpc('begin_video_publish_intent', {
    p_asset_id: assetId,
    p_placement_key: placement,
    p_expected_objects: expectedObjects,
    p_destination_bucket: publicBucket,
    p_actor: actor,
  });
  throwDatabaseError('Unable to reserve video publication', intentError);
  const publishIntentId = requireRecord(intentId, 'Video publication intent was not created.');

  try {
    const publicObjects = [];
    for (const output of outputRequirements) {
      const source = objectByRole.get(output.source);
      if (!source || source.access_level !== 'private' || source.deletion_state !== 'present') {
        throw new Error(`The ${output.source} output is missing from private storage.`);
      }

      const destinationKey = `published/${assetId}/${output.file}`;
      const sourceLocation: VideoObjectLocation = {
        storage_provider: source.storage_provider,
        access_level: source.access_level,
        bucket_name: source.bucket_name,
        object_key: source.object_key,
      };
      const destinationLocation: VideoObjectLocation = {
        storage_provider: source.storage_provider,
        access_level: 'public',
        bucket_name: publicBucket,
        object_key: destinationKey,
      };
      await copyVideoObject(sourceLocation, destinationLocation, output.mime);
      publicObjects.push({
        asset_id: assetId,
        role: output.role,
        storage_provider: destinationLocation.storage_provider,
        access_level: destinationLocation.access_level,
        bucket_name: publicBucket,
        object_key: destinationKey,
        public_url: getVideoPublicUrl(destinationLocation),
        mime_type: output.mime,
        size_bytes: source.size_bytes,
        deletion_state: 'present',
      });
    }

    const { error: publicObjectsError } = await supabase.from('video_asset_objects')
      .upsert(publicObjects, { onConflict: 'asset_id,role' });
    throwDatabaseError('Unable to register published video files', publicObjectsError);

    const { data, error } = await supabase.rpc('publish_video_asset', {
      p_asset_id: assetId,
      p_placement_key: placement,
      p_actor: actor,
      p_intent_id: publishIntentId,
    });
    throwDatabaseError('Unable to publish video atomically', error);
    return data;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Video publishing failed.';
    const { error: failureError } = await supabase.rpc('fail_video_publish_intent', {
      p_intent_id: publishIntentId,
      p_error: message,
      p_actor: actor,
    });
    if (failureError) {
      throw new Error(`Publishing failed and its recovery state could not be recorded: ${failureError.message}. Original error: ${message}`);
    }
    throw error;
  }
}

export async function restoreVideoAsset(assetId: string, placement: VideoPlacement, actor: string) {
  if (!VIDEO_PLACEMENTS.includes(placement)) {
    throw new Error('Unsupported video placement.');
  }
  const supabase = getAdminDatabase();
  const { data: asset, error: assetError } = await supabase
    .from('video_assets')
    .select('id,lifecycle_state,delete_after,legacy_protected')
    .eq('id', assetId)
    .single();
  throwDatabaseError('Unable to load video for recovery', assetError);
  const assetRecord = requireRecord(asset, 'Video asset was not found.');

  if (
    assetRecord.lifecycle_state !== 'pending_deletion' ||
    assetRecord.legacy_protected ||
    !assetRecord.delete_after ||
    new Date(assetRecord.delete_after).getTime() <= Date.now()
  ) {
    throw new Error('The recovery period has expired or this video is not restorable.');
  }

  const { data: objects, error: objectError } = await supabase
    .from('video_asset_objects')
    .select('role,storage_provider,access_level,bucket_name,object_key,deletion_state')
    .eq('asset_id', assetId)
    .in('role', ['published_webm', 'published_mp4', 'published_poster']);
  throwDatabaseError('Unable to verify recovery files', objectError);

  for (const object of objects || []) {
    if (!object.bucket_name || object.deletion_state !== 'present') {
      throw new Error('One or more video files have already been removed.');
    }
    const metadata = await getVideoObjectMetadata({
      storage_provider: object.storage_provider,
      access_level: object.access_level,
      bucket_name: object.bucket_name,
      object_key: object.object_key,
    });
    if (!metadata) throw new Error('One or more video files have already been removed.');
  }
  if (objects?.length !== 3) {
    throw new Error('WebM, MP4, and poster files are required to restore this video.');
  }

  const { data, error } = await supabase.rpc('restore_video_asset', {
    p_asset_id: assetId,
    p_placement_key: placement,
    p_actor: actor,
  });
  throwDatabaseError('Unable to restore video atomically', error);
  return data;
}

export async function retryVideoCleanup(assetId: string, actor: string) {
  const supabase = getAdminDatabase();
  const { data: asset, error: assetError } = await supabase
    .from('video_assets')
    .select('id,lifecycle_state,legacy_protected,delete_after')
    .eq('id', assetId)
    .single();
  throwDatabaseError('Unable to load cleanup status', assetError);
  const assetRecord = requireRecord(asset, 'Video asset was not found.');
  if (
    assetRecord.legacy_protected ||
    !['pending_deletion', 'cleanup_failed'].includes(assetRecord.lifecycle_state) ||
    !assetRecord.delete_after
  ) {
    throw new Error('This video is not eligible for cleanup retry.');
  }

  const { error: jobError } = await supabase.from('video_cleanup_jobs')
    .upsert({
      asset_id: assetId,
      status: 'queued',
      scheduled_at: assetRecord.delete_after,
      last_error: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'asset_id' });
  throwDatabaseError('Unable to queue cleanup retry', jobError);

  const { error: eventError } = await supabase.from('video_lifecycle_events').insert({
    asset_id: assetId,
    event_type: 'cleanup_retry_requested',
    actor,
  });
  throwDatabaseError('Unable to record cleanup retry event', eventError);
  let taskName: string;
  try {
    taskName = await enqueueVideoTask({ kind: 'cleanup', assetId });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Task queue unavailable.';
    const { error: updateError } = await supabase.from('video_cleanup_jobs')
      .update({
        status: 'failed',
        last_error: message,
        updated_at: new Date().toISOString(),
      })
      .eq('asset_id', assetId);
    throwDatabaseError('Unable to record cleanup queue failure', updateError);
    throw new Error('Video cleanup could not be queued. Retry cleanup from the CMS.');
  }
  return { assetId, taskName };
}

export async function queueVideoReconciliationScan(actor: string) {
  const taskName = await enqueueVideoTask({ kind: 'reconcile' });
  const { error } = await getAdminDatabase().from('video_lifecycle_events').insert({
    event_type: 'video_reconciliation_scan_queued',
    actor,
    details: { task_name: taskName },
  });
  throwDatabaseError('Unable to record reconciliation scan request', error);
  return { taskName };
}

export async function verifyVideoReconciliationCandidate(candidateId: string, actor: string) {
  const { data, error } = await getAdminDatabase().rpc('verify_video_reconciliation_candidate', {
    p_candidate_id: candidateId,
    p_external_references_checked: true,
    p_actor: actor,
  });
  throwDatabaseError('Unable to verify reconciliation references', error);
  return data;
}

export async function approveVideoReconciliationCandidate(candidateId: string, actor: string) {
  const { data, error } = await getAdminDatabase().rpc('approve_video_reconciliation_candidate', {
    p_candidate_id: candidateId,
    p_actor: actor,
  });
  throwDatabaseError('Unable to approve reconciliation deletion', error);
  return data;
}

export async function requestVideoReconciliationDeletion(candidateId: string, actor: string) {
  const supabase = getAdminDatabase();
  const { data: candidate, error: candidateError } = await supabase
    .from('video_reconciliation_candidates')
    .select('id,status,approved_at,grace_until,deletion_lease_until')
    .eq('id', candidateId)
    .single();
  throwDatabaseError('Unable to load reconciliation candidate', candidateError);
  const record = requireRecord(candidate, 'Reconciliation candidate was not found.');
  const reclaimableLease = record.status === 'deleting'
    && (!record.deletion_lease_until || new Date(record.deletion_lease_until).getTime() <= Date.now());
  if ((!['approved', 'failed'].includes(record.status) && !reclaimableLease) || !record.approved_at) {
    throw new Error('Only an approved candidate can be deleted or retried.');
  }
  if (new Date(record.grace_until).getTime() > Date.now()) {
    throw new Error('The reconciliation grace period has not expired.');
  }

  const taskName = await enqueueVideoTask({ kind: 'reconcile-delete', candidateId });
  const { error: eventError } = await supabase.from('video_lifecycle_events').insert({
    event_type: 'video_reconciliation_deletion_queued',
    actor,
    details: { candidate_id: candidateId, task_name: taskName },
  });
  throwDatabaseError('Unable to record reconciliation deletion request', eventError);
  return { taskName };
}

export async function getVideoLifecycleDashboard() {
  const supabase = getAdminDatabase();
  const [settingsResponse, assetsResponse, placementsResponse, cleanupResponse, historyResponse, candidatesResponse] = await Promise.all([
    supabase.from('video_lifecycle_settings')
      .select('max_upload_bytes,max_duration_seconds,max_width,max_height,accepted_mime_types,cleanup_enabled,migration_dry_run')
      .eq('id', 1)
      .single(),
    supabase.from('video_assets')
      .select(`
        id,display_name,lifecycle_state,origin,legacy_protected,legacy_url,declared_mime_type,
        original_size_bytes,duration_ms,width,height,delete_after,uploaded_by,uploaded_at,created_at,
        video_asset_objects(id,role,storage_provider,access_level,bucket_name,object_key,public_url,mime_type,size_bytes,deletion_state,last_deletion_error),
        video_processing_jobs(id,attempt,status,stage,progress_percent,error_code,error_message,created_at,updated_at)
      `)
      .order('created_at', { ascending: false }),
    supabase.from('video_asset_placements')
      .select('placement_key,asset_id,updated_at'),
    supabase.from('video_cleanup_jobs')
      .select('id,asset_id,status,attempt_count,scheduled_at,last_error')
      .in('status', ['dry_run', 'queued', 'running', 'failed'])
      .order('scheduled_at', { ascending: true }),
    supabase.from('video_replacement_history')
      .select('id,placement_key,previous_asset_id,new_asset_id,replaced_at,recovery_until,outcome')
      .order('replaced_at', { ascending: false })
      .limit(100),
    supabase.from('video_reconciliation_candidates')
      .select('id,asset_id,storage_provider,access_level,bucket_name,object_key,role,candidate_kind,status,detected_at,grace_until,external_references_checked,approved_at,deletion_lease_until,last_error')
      .order('detected_at', { ascending: false })
      .limit(100),
  ]);
  throwDatabaseError('Unable to load video upload settings', settingsResponse.error);
  throwDatabaseError('Unable to load video assets', assetsResponse.error);
  throwDatabaseError('Unable to load video placements', placementsResponse.error);
  throwDatabaseError('Unable to load cleanup jobs', cleanupResponse.error);
  throwDatabaseError('Unable to load replacement history', historyResponse.error);
  throwDatabaseError('Unable to load reconciliation candidates', candidatesResponse.error);

  const assets = await Promise.all((assetsResponse.data || []).map(async (asset) => {
    const objects = await Promise.all((asset.video_asset_objects || []).map(async (object) => {
      let previewUrl = object.public_url;
      if (
        !previewUrl &&
        isVideoStorageConfigured() &&
        object.access_level === 'private' &&
        object.bucket_name &&
        object.deletion_state === 'present'
      ) {
        previewUrl = await createVideoDownloadUrl({
          storage_provider: object.storage_provider,
          access_level: object.access_level,
          bucket_name: object.bucket_name,
          object_key: object.object_key,
        });
      }
      return {
        id: object.id,
        role: object.role,
        storage_provider: object.storage_provider,
        access_level: object.access_level,
        public_url: object.public_url,
        preview_url: previewUrl,
        mime_type: object.mime_type,
        size_bytes: object.size_bytes,
        deletion_state: object.deletion_state,
        last_deletion_error: object.last_deletion_error,
      };
    }));
    return {
      ...asset,
      video_asset_objects: objects,
      video_processing_jobs: asset.video_processing_jobs || [],
    };
  }));
  return {
    settings: settingsResponse.data,
    assets,
    placements: placementsResponse.data || [],
    cleanupJobs: cleanupResponse.data || [],
    replacementHistory: historyResponse.data || [],
    reconciliationCandidates: candidatesResponse.data || [],
  };
}

export async function getPublishedVideoPlacement(placement: VideoPlacement): Promise<PublishedVideoSources | null> {
  if (!isVideoLifecycleEnabled()) {
    return null;
  }
  const supabase = getAdminDatabase();
  const { data, error } = await supabase.rpc('get_published_video_placements');
  throwDatabaseError('Unable to load published video placements', error);
  const match = (data || []).find((row: { placement_key: string }) => row.placement_key === placement);
  if (!match) {
    return null;
  }
  return {
    assetId: match.asset_id,
    webmUrl: match.webm_url,
    mp4Url: match.mp4_url,
    posterUrl: match.poster_url,
  };
}