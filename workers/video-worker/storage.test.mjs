import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkerStorageProvider } from './storage.mjs';

const location = {
  storage_provider: 'supabase_storage',
  access_level: 'private',
  bucket_name: 'video-originals',
  object_key: 'originals/example/source.mp4',
};

test('Supabase metadata lookup returns size and MIME type', async () => {
  const supabase = {
    storage: {
      from(bucket) {
        assert.equal(bucket, location.bucket_name);
        return {
          async info(key) {
            assert.equal(key, location.object_key);
            return { data: { size: 12, contentType: 'video/mp4' }, error: null };
          },
        };
      },
    },
  };
  const metadata = await getWorkerStorageProvider('supabase_storage', supabase).getMetadata(location);
  assert.deepEqual(metadata, { size: 12, contentType: 'video/mp4' });
});

test('Supabase object deletion targets only the exact bucket key', async () => {
  let removed;
  const supabase = {
    storage: {
      from(bucket) {
        return {
          async remove(keys) {
            removed = { bucket, keys };
            return { data: [], error: null };
          },
        };
      },
    },
  };
  await getWorkerStorageProvider('supabase_storage', supabase).deleteObject(location);
  assert.deepEqual(removed, { bucket: location.bucket_name, keys: [location.object_key] });
});

test('missing Supabase objects are safe during reconciliation scans', async () => {
  const supabase = {
    storage: {
      from() {
        return {
          async info() {
            return { data: null, error: { status: 404, message: 'not found' } };
          },
        };
      },
    },
  };
  const metadata = await getWorkerStorageProvider('supabase_storage', supabase).getMetadata(location);
  assert.equal(metadata, null);
});

test('deleting an already-missing Supabase object is idempotent', async () => {
  const supabase = {
    storage: {
      from() {
        return {
          async remove() {
            return { data: null, error: { status: 404, message: 'not found' } };
          },
        };
      },
    },
  };
  await assert.doesNotReject(() =>
    getWorkerStorageProvider('supabase_storage', supabase).deleteObject(location)
  );
});

test('R2 cannot be used until its provider adapter is implemented', () => {
  assert.throws(
    () => getWorkerStorageProvider('r2', {}),
    /R2 worker storage adapter is not implemented/
  );
});
