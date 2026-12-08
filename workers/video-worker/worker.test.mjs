import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSignature, validateVideoMetadata, WorkerError } from './worker.mjs';

test('accepts WebM signature', () => {
  assert.equal(validateSignature(Buffer.from('1a45dfa3', 'hex'), 'video/webm'), 'webm');
});

test('rejects MIME type that does not match the QuickTime signature', () => {
  const header = Buffer.from([0, 0, 0, 24, ...Buffer.from('ftypqt  '), ...Buffer.alloc(20)]);
  assert.throws(
    () => validateSignature(header, 'video/mp4'),
    (error) => error instanceof WorkerError && error.code === 'mime_signature_mismatch'
  );
});

test('rejects duration and resolution over configured limits', () => {
  const settings = { max_duration_seconds: 60, max_width: 1920, max_height: 1080 };
  assert.throws(
    () => validateVideoMetadata(61, 1920, 1080, settings),
    (error) => error instanceof WorkerError && error.code === 'duration_limit'
  );
  assert.throws(
    () => validateVideoMetadata(60, 1920, 1081, settings),
    (error) => error instanceof WorkerError && error.code === 'resolution_limit'
  );
});

test('accepts the configured duration and resolution boundaries', () => {
  assert.doesNotThrow(() => validateVideoMetadata(
    60,
    1920,
    1080,
    { max_duration_seconds: 60, max_width: 1920, max_height: 1080 }
  ));
});
