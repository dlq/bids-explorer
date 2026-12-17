import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { TablePageProgress } from '../../core/tableTypes';
import { loadTablePreview, scanTablePage } from '../../sources/tablePaging';

void test('event paging retains inherited definitions, literal tokens, repeated onsets and checked scope', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'bids-events-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dataset = pathToFileURL(root).href;
  const dir = join(root, 'sub-01', 'func');
  await mkdir(dir, { recursive: true });
  const path = join(dir, 'sub-01_task-rest_events.tsv');
  const uri = pathToFileURL(path).href;
  const dictionary = join(root, 'task-rest_events.json');
  await writeFile(dictionary, '{"trial_type":{"Description":"Stimulus"}}');
  const header = 'onset\tduration\ttrial_type\tcode\r\n';
  const text =
    header +
    '-1.0\tn/a\tearly\t0001\r\n'.repeat(10000) +
    '0\t1\r\n' +
    '0.000\t1.20\t"late trial"\t0002\r\n'.repeat(50) +
    '0.000\t1.20\t"late ""trial"""\t0003';
  await writeFile(path, text);
  const signal = new AbortController().signal;
  const preview = await loadTablePreview(uri, signal, dataset);
  assert.equal(preview.kind, 'events');
  assert.equal(preview.dictionary?.fields?.[0].sourceUri, pathToFileURL(dictionary).href);
  const updates: TablePageProgress[] = [];
  const record = (progress: TablePageProgress) => updates.push(progress);
  const first = await scanTablePage(uri, 0, 'LATE', signal, record);
  assert.equal(first.progress.checked, 10052);
  assert.equal(first.progress.matched, 51);
  assert.equal(first.data.table.unevenRows, 1);
  assert.equal(first.data.table.rows.length, 50);
  assert.equal(first.data.table.rows[49].line, 10052);
  const snapshot = first.data.table.snapshot;
  const last = await scanTablePage(uri, 1, 'LATE', signal, record, snapshot);
  assert.equal(last.data.kind, 'events');
  assert.equal(last.data.table.identifierColumn, '');
  assert.deepEqual(last.data.table.duplicateIds, []);
  assert.deepEqual(last.data.table.rows, [
    {
      line: 10053,
      cells: ['0.000', '1.20', 'late "trial"', '0003'],
      tokens: ['0.000', '1.20', '"late ""trial"""', '0003'],
    },
  ]);
  const cancel = new AbortController();
  await assert.rejects(
    scanTablePage(
      uri,
      0,
      'late',
      cancel.signal,
      (p) => {
        record(p);
        if (p.checked > 0) cancel.abort();
      },
      snapshot,
    ),
    /abort/i,
  );
  assert.equal(updates.at(-1)?.state, 'cancelled');
  assert.equal(updates.at(-1)?.matched, 0);
  assert.ok(updates.at(-1)!.checked < 10000);
  assert.equal(await readFile(path, 'utf8'), text);
  await rename(path, path + '.old');
  await writeFile(path, text + '\n"broken');
  await assert.rejects(scanTablePage(uri, 1, 'late', signal, record, snapshot), /changed/);
  await assert.rejects(scanTablePage(uri, 0, 'late', signal, record), /Unterminated/);
  assert.equal(updates.at(-1)?.state, 'failed');
  await writeFile(path, header + '0\t1\tA\t001');
  assert.equal((await loadTablePreview(uri, signal, dataset)).data?.table.rows[0].cells[3], '001');
  const sessions = join(root, 'sub-01', 'sub-01_sessions.tsv');
  await writeFile(sessions, 'session_id\nses-001\n' + 'ses-002\n'.repeat(10000));
  await assert.rejects(loadTablePreview(pathToFileURL(sessions).href, signal, dataset), /10,000/);
});
