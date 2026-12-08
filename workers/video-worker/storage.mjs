import { createReadStream, createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

function requireSupabaseLocation(location) {
  if (
    location.storage_provider !== 'supabase_storage' ||
    !['private', 'public'].includes(location.access_level) ||
    !location.bucket_name ||
    !location.object_key
  ) {
    throw new Error('Unsupported or incomplete video storage location.');
  }
}

export function getWorkerStorageProvider(provider, supabase) {
  if (provider === 'r2') {
    throw new Error('The R2 worker storage adapter is not implemented yet.');
  }
  if (provider !== 'supabase_storage') {
    throw new Error(`Unsupported video storage provider: ${provider}`);
  }

  return {
    async getMetadata(location) {
      requireSupabaseLocation(location);
      const { data, error } = await supabase.storage
        .from(location.bucket_name)
        .info(location.object_key);
      if (error && Number(error.status || error.statusCode) === 404) return null;
      if (error) throw new Error(`Unable to inspect video object: ${error.message}`);
      return {
        size: Number(data.size || 0),
        contentType: data.contentType || data.metadata?.mimetype || null,
      };
    },

    async downloadToFile(location, destinationPath) {
      requireSupabaseLocation(location);
      const { data, error } = await supabase.storage
        .from(location.bucket_name)
        .download(location.object_key);
      if (error) throw new Error(`Unable to download video object: ${error.message}`);
      await pipeline(Readable.fromWeb(data.stream()), createWriteStream(destinationPath));
    },

    async uploadFromFile(location, sourcePath, size, contentType, cacheControl) {
      requireSupabaseLocation(location);
      const { error } = await supabase.storage
        .from(location.bucket_name)
        .upload(location.object_key, createReadStream(sourcePath), {
          contentType,
          cacheControl,
          upsert: true,
        });
      if (error) throw new Error(`Unable to store video object (${size} bytes): ${error.message}`);
    },

    async deleteObject(location) {
      requireSupabaseLocation(location);
      const { error } = await supabase.storage
        .from(location.bucket_name)
        .remove([location.object_key]);
      if (error && Number(error.status || error.statusCode) === 404) return;
      if (error) throw new Error(`Unable to delete video object: ${error.message}`);
    },
  };
}
