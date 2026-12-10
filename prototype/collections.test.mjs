import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectAcquisitionRows as desktop } from '../out/core/acquisitions.js';
import {
  projectAcquisitionRows as browser,
  acquisitionCollection,
} from '../dist/bids-explorer-web/src/core/acquisitions.js';

test('browser and desktop project the same qMRI variants, resources and provider-qualified source choices', async () => {
  const entries = [];
  for (const [suffix, entity, values] of [
    ['VFA', 'flip', ['02', '10']],
    ['IRT1', 'inv', ['02', '10']],
    ['MTR', 'mt', ['off', 'on']],
  ]) {
    for (const token of [...values.map((value) => `${entity}-${value}_`), '']) {
      const name = `sub-01_${token}${suffix}.${token ? 'nii.gz' : 'json'}`;
      entries.push({
        name,
        relativePath: 'sub-01/anat/' + name,
        datasetUri: 'https://provider.test/study',
        uri: 'https://provider.test/objects/' + entries.length,
        kind: 'file',
        logical: { kind: 'resource', sources: [] },
      });
    }
  }
  for (const complete of [true, false]) {
    const host = await desktop(entries, complete, new AbortController().signal);
    const web = await browser(entries, complete, new AbortController().signal);
    assert.deepEqual(web, host);
    assert.equal(web.length, complete ? 3 : 9);
    if (complete)
      for (const row of web) {
        const collection = acquisitionCollection(row);
        assert.equal(collection.variants.length, 2);
        assert.equal(row.members.length, 1);
        assert.ok(
          collection.variants.every((variant) =>
            variant.image.uri.startsWith('https://provider.test/objects/'),
          ),
        );
      }
  }
  const duplicates = [
    entries[0],
    { ...entries[0], uri: 'https://provider.test/duplicate' },
    entries[1],
  ];
  const web = await browser(duplicates, true, new AbortController().signal);
  assert.deepEqual(web, await desktop(duplicates, true, new AbortController().signal));
  assert.equal(web.length, 3);
  assert.deepEqual(
    new Set(web.map((row) => ('image' in row ? row.image.uri : row.uri))),
    new Set(duplicates.map((row) => row.uri)),
  );
  assert.ok(web.every((row) => !('image' in row) || !acquisitionCollection(row)));
  await assert.rejects(browser(entries, true, AbortSignal.abort()), { name: 'AbortError' });
});
