import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { readNiftiStream } from '../../webview/niftiStream';
import { niftiFixture } from '../niftiFixture';

void test('3D streaming preserves the image, ignores bounded trailers and drains EOF', async () => {
  const image = gunzipSync(niftiFixture());
  let ended = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(Buffer.concat([image, Buffer.from('trailer')]));
      controller.close();
      ended = true;
    },
  });
  const complete = await readNiftiStream(stream, () =>
    assert.fail('A 3D scan does not need a 4D preview'),
  );
  assert.deepEqual(Buffer.from(complete), image);
  assert.equal(ended, true);
});

void test('invalid headers, ranks, offsets, datatypes and dimensions are rejected before preview', async () => {
  const mutations: ((bytes: Buffer) => void)[] = [
    (bytes) => bytes.writeInt32LE(42, 0),
    (bytes) => bytes.write('ni1\0', 344),
    (bytes) => bytes.writeInt16LE(0, 40),
    (bytes) => bytes.writeInt16LE(8, 40),
    (bytes) => bytes.writeFloatLE(Number.NaN, 108),
    (bytes) => bytes.writeFloatLE(348, 108),
    (bytes) => bytes.writeInt16LE(16, 70),
    (bytes) => bytes.writeInt16LE(0, 42),
  ];
  for (const mutate of mutations) {
    const bytes = gunzipSync(niftiFixture());
    mutate(bytes);
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
      },
      cancel() {
        cancelled = true;
      },
    });
    await assert.rejects(
      readNiftiStream(stream, () => assert.fail('Invalid scan rendered')),
      /NIfTI|datatype/,
    );
    assert.equal(cancelled, true);
  }
});

void test('decoded trailer limits cancel a source without buffering a gigabyte', async () => {
  const image = gunzipSync(niftiFixture());
  const trailer = new Uint8Array(16 * 1024 * 1024);
  let pulls = 0,
    cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(pulls++ === 0 ? image : trailer);
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(
    readNiftiStream(stream, () => assert.fail('No 4D preview')),
    /decoded size limit/,
  );
  assert.equal(cancelled, true);
  assert.ok(pulls < 70, 'The reader stops the source at its decoded byte budget');
});

void test('large first frames skip progressive preview, and cleanup failures do not replace read errors', async () => {
  const bytes = gunzipSync(niftiFixture());
  bytes.writeInt16LE(4, 40);
  for (const offset of [42, 44, 46]) bytes.writeInt16LE(513, offset);
  bytes.writeInt16LE(2, 48);
  // A declared large image is truncated immediately: no large payload fixture is created.
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  await assert.rejects(
    readNiftiStream(stream, () => assert.fail('The first frame exceeds the preview budget')),
    /ended before/,
  );
  const invalid = Buffer.alloc(348);
  const broken = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(invalid);
    },
    cancel() {
      return Promise.reject(new Error('cleanup failed'));
    },
  });
  await assert.rejects(
    readNiftiStream(broken, () => assert.fail('No preview')),
    /Invalid NIfTI header/,
  );
});

void test('shows the first frame before the remaining chunks are available', async () => {
  const first = gunzipSync(niftiFixture());
  first.writeInt16LE(4, 40);
  first.writeInt16LE(2, 48);
  const second = Buffer.alloc(8, 222);
  let writer!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      writer = controller;
      controller.enqueue(first.subarray(0, 200));
      controller.enqueue(first.subarray(200));
    },
  });
  let shown = false;
  const complete = await readNiftiStream(stream, (preview, frames) => {
    shown = true;
    assert.equal(frames, 2);
    assert.equal(new DataView(preview).getInt16(40, true), 3);
    assert.equal(new DataView(preview).getInt16(48, true), 1);
    assert.deepEqual(Buffer.from(preview).subarray(352), first.subarray(352));
    writer.enqueue(second);
    writer.close();
    return Promise.resolve();
  });
  assert.equal(shown, true);
  assert.deepEqual(Buffer.from(complete), Buffer.concat([first, second]));
});

void test('rejects a truncated image even if its preview was complete', async () => {
  const first = gunzipSync(niftiFixture());
  first.writeInt16LE(4, 40);
  first.writeInt16LE(2, 48);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(first);
      controller.close();
    },
  });
  let shown = false;
  await assert.rejects(
    readNiftiStream(stream, () => {
      shown = true;
      return Promise.resolve();
    }),
    /ended before/,
  );
  assert.equal(shown, true);
});

void test('preserves big-endian NIfTI-2 geometry and voxel offset in the preview', async () => {
  const data = Buffer.alloc(564);
  data.writeInt32BE(540);
  data.set([110, 43, 50, 0, 13, 10, 26, 10], 4);
  data.writeInt16BE(4, 12);
  data.writeInt16BE(16, 14);
  for (const [index, size] of [4n, 2n, 1n, 1n, 2n].entries())
    data.writeBigInt64BE(size, 16 + 8 * index);
  data.writeBigInt64BE(556n, 168);
  data.set([1, 2, 3, 4, 5, 6, 7, 8], 556);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(data);
      controller.close();
    },
  });
  const complete = await readNiftiStream(stream, (preview, frames) => {
    assert.equal(frames, 2);
    const first = Buffer.from(preview);
    assert.equal(first.readBigInt64BE(16), 3n);
    assert.equal(first.readBigInt64BE(168), 556n);
    assert.deepEqual(first.subarray(556), data.subarray(556, 560));
    return Promise.resolve();
  });
  assert.deepEqual(Buffer.from(complete), data);
});

void test('rejects oversized declared data and cancels the unread stream', async () => {
  const header = gunzipSync(niftiFixture());
  for (const offset of [42, 44, 46]) header.writeInt16LE(32767, offset);
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(header);
    },
    cancel() {
      cancelled = true;
    },
  });
  await assert.rejects(
    readNiftiStream(stream, () => assert.fail('Oversized data must not render')),
    /decoded size limit/,
  );
  assert.equal(cancelled, true);
});
