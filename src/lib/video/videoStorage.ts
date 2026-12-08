import { getSupabaseAdminClient } from '@/lib/supabase/server';
import type { VideoObjectLocation, VideoStorageProviderName } from '@/lib/video/videoTypes';

export interface VideoObjectMetadata {
  ContentLength: number;
  ContentType: string | null;
}

export interface VideoStorageProvider {
  createSignedUploadUrl(location: VideoObjectLocation): Promise<string>;
  getMetadata(location: VideoObjectLocation): Promise<VideoObjectMetadata | null>;
  createSignedDownloadUrl(location: VideoObjectLocation): Promise<string>;
  copyObject(source: VideoObjectLocation, destination: VideoObjectLocation): Promise<void>;
  deleteObject(location: VideoObjectLocation): Promise<void>;
  getPublicUrl(location: VideoObjectLocation): string;
}

function getSupabaseAdmin() {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new Error('Video storage requires server-side Supabase service-role configuration.');
  }
  return client;
}

class SupabaseStorageProvider implements VideoStorageProvider {
  async createSignedUploadUrl(location: VideoObjectLocation): Promise<string> {
    this.assertLocation(location, 'private');
    const { data, error } = await getSupabaseAdmin()
      .storage
      .from(location.bucket_name)
      .createSignedUploadUrl(location.object_key, { upsert: false });
    if (error) throw new Error(`Unable to create signed video upload: ${error.message}`);
    return data.signedUrl;
  }

  async getMetadata(location: VideoObjectLocation): Promise<VideoObjectMetadata | null> {
    this.assertUsableLocation(location);
    const { data, error } = await getSupabaseAdmin()
      .storage
      .from(location.bucket_name)
      .info(location.object_key);
    if (error && Number(error.status || error.statusCode) === 404) return null;
    if (error) throw new Error(`Unable to inspect video object: ${error.message}`);
    return {
      ContentLength: Number(data.size || 0),
      ContentType: data.contentType || data.metadata?.mimetype || null,
    };
  }

  async createSignedDownloadUrl(location: VideoObjectLocation): Promise<string> {
    this.assertLocation(location, 'private');
    const { data, error } = await getSupabaseAdmin()
      .storage
      .from(location.bucket_name)
      .createSignedUrl(location.object_key, 300);
    if (error) throw new Error(`Unable to create video preview URL: ${error.message}`);
    return data.signedUrl;
  }

  async copyObject(source: VideoObjectLocation, destination: VideoObjectLocation): Promise<void> {
    this.assertLocation(source, 'private');
    this.assertLocation(destination, 'public');
    const { error } = await getSupabaseAdmin()
      .storage
      .from(source.bucket_name)
      .copy(source.object_key, destination.object_key, { destinationBucket: destination.bucket_name });
    if (error) throw new Error(`Unable to promote video object: ${error.message}`);
  }

  async deleteObject(location: VideoObjectLocation): Promise<void> {
    this.assertUsableLocation(location);
    const { error } = await getSupabaseAdmin()
      .storage
      .from(location.bucket_name)
      .remove([location.object_key]);
    if (error && Number(error.status || error.statusCode) === 404) return;
    if (error) throw new Error(`Unable to delete video object: ${error.message}`);
  }

  getPublicUrl(location: VideoObjectLocation): string {
    this.assertLocation(location, 'public');
    return getSupabaseAdmin()
      .storage
      .from(location.bucket_name)
      .getPublicUrl(location.object_key)
      .data.publicUrl;
  }

  private assertLocation(location: VideoObjectLocation, accessLevel: 'private' | 'public'): void {
    this.assertUsableLocation(location);
    if (location.access_level !== accessLevel) {
      throw new Error(`Supabase Storage cannot perform this ${accessLevel} object operation.`);
    }
  }

  private assertUsableLocation(location: VideoObjectLocation): void {
    if (
      location.storage_provider !== 'supabase_storage' ||
      !['private', 'public'].includes(location.access_level) ||
      !location.bucket_name ||
      !location.object_key
    ) {
      throw new Error('Unsupported or incomplete Supabase Storage object location.');
    }
  }
}

const supabaseStorageProvider = new SupabaseStorageProvider();

export function getVideoStorageProvider(provider: VideoStorageProviderName | 'legacy'): VideoStorageProvider {
  if (provider === 'supabase_storage') return supabaseStorageProvider;
  if (provider === 'r2') {
    throw new Error('The R2 storage provider is not implemented yet.');
  }
  throw new Error(`Storage operations are not available for provider: ${provider}`);
}

export function getConfiguredVideoStorageProvider(): VideoStorageProviderName {
  const provider = process.env.VIDEO_STORAGE_PROVIDER || 'supabase_storage';
  if (provider !== 'supabase_storage') {
    throw new Error(`Video storage provider ${provider} is not configured.`);
  }
  return provider;
}

export function isVideoStorageConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.VIDEO_PRIVATE_BUCKET &&
    process.env.VIDEO_PUBLIC_BUCKET &&
    (!process.env.VIDEO_STORAGE_PROVIDER || process.env.VIDEO_STORAGE_PROVIDER === 'supabase_storage')
  );
}

export function getVideoBuckets(provider = getConfiguredVideoStorageProvider()) {
  if (provider === 'r2') {
    return {
      provider,
      privateBucket: process.env.R2_PRIVATE_BUCKET || '',
      publicBucket: process.env.R2_PUBLIC_BUCKET || '',
    };
  }
  return {
    provider,
    privateBucket: process.env.VIDEO_PRIVATE_BUCKET || 'video-originals',
    publicBucket: process.env.VIDEO_PUBLIC_BUCKET || 'video-published',
  };
}

export function createVideoUploadUrl(location: VideoObjectLocation): Promise<string> {
  return getVideoStorageProvider(location.storage_provider).createSignedUploadUrl(location);
}

export function getVideoObjectMetadata(location: VideoObjectLocation): Promise<VideoObjectMetadata | null> {
  return getVideoStorageProvider(location.storage_provider).getMetadata(location);
}

export function createVideoDownloadUrl(location: VideoObjectLocation): Promise<string> {
  const provider = getVideoStorageProvider(location.storage_provider);
  return location.access_level === 'public'
    ? Promise.resolve(provider.getPublicUrl(location))
    : provider.createSignedDownloadUrl(location);
}

export async function copyVideoObject(
  source: VideoObjectLocation,
  destination: VideoObjectLocation,
  contentType: string
): Promise<void> {
  const sourceProvider = getVideoStorageProvider(source.storage_provider);
  const destinationProvider = getVideoStorageProvider(destination.storage_provider);
  if (source.storage_provider !== destination.storage_provider) {
    throw new Error('Cross-provider video promotion is not supported.');
  }
  const [sourceMetadata, destinationMetadata] = await Promise.all([
    sourceProvider.getMetadata(source),
    destinationProvider.getMetadata(destination),
  ]);
  if (!sourceMetadata) throw new Error('Processed video source is missing from storage.');
  if (sourceMetadata.ContentType !== contentType) {
    throw new Error('Processed video MIME type does not match the publication manifest.');
  }
  if (destinationMetadata) {
    if (
      destinationMetadata.ContentLength === sourceMetadata.ContentLength &&
      destinationMetadata.ContentType === sourceMetadata.ContentType
    ) {
      return;
    }
    throw new Error('A different object already exists at the publication destination; reconciliation is required.');
  }
  await sourceProvider.copyObject(source, destination);
}

export function deleteVideoObject(location: VideoObjectLocation): Promise<void> {
  return getVideoStorageProvider(location.storage_provider).deleteObject(location);
}

export function getVideoPublicUrl(location: VideoObjectLocation): string {
  return getVideoStorageProvider(location.storage_provider).getPublicUrl(location);
}
