import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DirectoryEntry } from '../../core/directory';
import { SourceRevisions } from '../../sources/sourceRevisions';
const entry: DirectoryEntry = {
  datasetUri: 'file:///study',
  uri: 'file:///study/a',
  relativePath: 'a',
  name: 'a',
  kind: 'file',
};
void test('revision snapshots coalesce concurrent archive aliases and recheck each physical source once', async () => {
  let calls = 0;
  let modifiedAt = 1;
  const revisions = new SourceRevisions(
    {
      revision: () => {
        calls++;
        return Promise.resolve({ size: 10, modifiedAt });
      },
    },
    new AbortController().signal,
  );
  const archived = {
    ...entry,
    archive: {
      sourceUri: 'file:///study/a.zip',
      containerPath: 'a.zip',
      memberPath: 'a',
      memberIndex: 0,
    },
  };
  await Promise.all([
    revisions.track(entry),
    revisions.track(entry),
    revisions.track(archived),
    revisions.track({
      ...archived,
      archive: { ...archived.archive, memberPath: 'b', memberIndex: 1 },
    }),
  ]);
  assert.equal(calls, 2);
  await revisions.verify();
  assert.equal(calls, 4);
  modifiedAt++;
  await assert.rejects(revisions.verify(), /Source changed/);
});
void test('failed revision reads can retry, and cancellation never publishes a snapshot', async () => {
  let fail = true;
  const controller = new AbortController();
  const revisions = new SourceRevisions(
    {
      revision: () =>
        fail
          ? Promise.reject(new Error('unavailable'))
          : Promise.resolve({ size: 1, modifiedAt: 1 }),
    },
    controller.signal,
  );
  await assert.rejects(revisions.track(entry), /unavailable/);
  fail = false;
  await revisions.track(entry);
  await revisions.verify();
  controller.abort();
  await assert.rejects(revisions.track(entry), { name: 'AbortError' });
  await assert.rejects(revisions.verify(), { name: 'AbortError' });
  const empty = new SourceRevisions(
    { revision: () => Promise.resolve({ size: 1, modifiedAt: 1 }) },
    AbortSignal.abort(),
  );
  await assert.rejects(empty.verify(), { name: 'AbortError' });
});
void test('revision verification checks size changes and cancellation after asynchronous capture', async () => {
  let size = 1;
  const revisions = new SourceRevisions(
    { revision: () => Promise.resolve({ size, modifiedAt: 1 }) },
    new AbortController().signal,
    'Refresh this source',
  );
  await revisions.track(entry);
  size = 2;
  await assert.rejects(revisions.verify(), /Refresh this source/);
  const controller = new AbortController();
  const cancelled = new SourceRevisions(
    {
      revision: () => {
        controller.abort();
        return Promise.resolve({ size: 1, modifiedAt: 1 });
      },
    },
    controller.signal,
  );
  await assert.rejects(cancelled.track(entry), { name: 'AbortError' });
});
