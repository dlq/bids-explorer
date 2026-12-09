import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveFieldmapRelationships as desktop } from '../out/core/fieldmapRelationships.js';
import { resolveFieldmapRelationships as browser } from '../dist/bids-explorer-web/src/core/fieldmapRelationships.js';
import { parseJsonMetadata } from '../dist/bids-explorer-web/src/core/metadata.js';

async function scan(path, values, sourceUri) {
  const entry = {
    kind: 'file',
    datasetUri: 'https://portal.test/authorized/study',
    uri: sourceUri,
    relativePath: path,
    name: path.split('/').at(-1),
  };
  const json = { ...entry, uri: sourceUri + '/metadata', name: entry.name + '.json' };
  const text = JSON.stringify(values);
  const parsed = await parseJsonMetadata(
    {
      sourceUri: json.uri,
      text,
      revision: { size: text.length, modifiedAt: 1 },
      capturedAt: 'now',
    },
    new AbortController().signal,
  );
  return {
    entry,
    root: '',
    metadata: {
      target: entry,
      coverage: 'complete',
      status: 'resolved',
      issues: [],
      related: [],
      fields: parsed.fields.map((value) => ({ key: value.key, value, history: [value] })),
      sources: [{ entry: json, level: '', metadata: parsed }],
    },
  };
}

test('portable relationship artifact and extension resolve the same provider-qualified field-map snapshot', async () => {
  const path = 'sub-01/func/sub-01_task-rest_bold.nii.gz';
  const fieldmap = await scan(
    'sub-01/fmap/sub-01_dir-AP_epi.nii.gz',
    { IntendedFor: `bids::${path}`, B0FieldIdentifier: 'pair' },
    'https://portal.test/source/fmap',
  );
  const targets = await Promise.all(
    ['one', 'two'].map((id) =>
      scan(path, { B0FieldSource: 'pair' }, `https://portal.test/source/${id}`),
    ),
  );
  for (const coverage of ['complete', 'partial']) {
    const inventory = { coverage, scans: [fieldmap, ...targets] };
    const host = await desktop(fieldmap, inventory, new AbortController().signal);
    const web = await browser(fieldmap, inventory, new AbortController().signal);
    assert.deepEqual(web, host);
    assert.deepEqual(
      web.links.map((link) => link.status),
      coverage === 'complete' ? ['ambiguous', 'ambiguous'] : ['unchecked', 'unchecked'],
    );
    assert.deepEqual(
      web.links[0].candidates.map((candidate) => candidate.entry.uri),
      targets.map((target) => target.entry.uri),
    );
  }
});
