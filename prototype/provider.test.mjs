import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebDataset, readMember } from '../dist/bids-explorer-web/prototype/web/provider.js';
import { syntheticProvider } from '../dist/bids-explorer-web/prototype/web/synthetic.js';

import { folderProvider } from '../dist/bids-explorer-web/prototype/web/folder-provider.js';

const signal = new AbortController().signal;
const folder = 'sub-01/ses-01/func';

test('resolves exact root and scan sidecar values and preserves overridden provenance', async () => {
  const provider = syntheticProvider();
  const { members } = await provider.list(folder, signal);
  const scan = members.find(({ path }) => path.endsWith('.nii'));
  const { result, originals } = await new WebDataset(provider).inspect(scan, signal);
  assert.equal(result.status, 'resolved');
  const echo = result.fields.find(({ key }) => key === 'EchoTime');
  assert.deepEqual(
    echo.history.map(({ valueText }) => valueText),
    ['0.028', '0.031'],
  );
  assert.deepEqual(
    echo.history.map(({ sourceUri }) => originals.get(sourceUri).path),
    ['task-rest_bold.json', `${folder}/sub-01_ses-01_task-rest_bold.json`],
  );
  assert.equal(result.fields.find(({ key }) => key === 'RepetitionTime').value.valueText, '2');
  const bytes = await readMember(provider, scan, 1024 * 1024, signal);
  assert.equal(new DataView(bytes).getInt16(48, true), 8);
  assert.equal(new DataView(bytes).getInt16(352 + 2 * (16 + 32 * (20 + 40 * 12)), true), 112);
});

test('a swappable provider preserves incomplete coverage and duplicate physical sources', async () => {
  const provider = syntheticProvider();
  const scan = (await provider.list(folder, signal)).members.find(({ path }) =>
    path.endsWith('.nii'),
  );
  const alternate = {
    ...provider,
    async list(path, abort) {
      const branch = await provider.list(path, abort);
      if (path !== '') return branch;
      const original = branch.members.find((member) => member.path === 'task-rest_bold.json');
      return {
        coverage: 'incomplete',
        members: [...branch.members, { ...original, id: 'copy', source: 'Other store' }],
      };
    },
    read(member, maxBytes, abort) {
      return provider.read(
        member.id === 'copy' ? { ...member, id: member.path } : member,
        maxBytes,
        abort,
      );
    },
  };
  const { result, originals } = await new WebDataset(alternate).inspect(scan, signal);
  assert.equal(result.coverage, 'incomplete');
  assert.equal(result.status, 'unresolved');
  assert.deepEqual(result.fields, []);
  assert.match(result.issues.join(' '), /Ambiguous JSON/);
  assert.equal(originals.get(JSON.stringify(['copy', '1'])).source, 'Other store');
});

test('rejects oversized, stale and cancelled reads', async () => {
  const provider = syntheticProvider();
  const scan = (await provider.list(folder, signal)).members.find(({ path }) =>
    path.endsWith('.nii'),
  );
  await assert.rejects(readMember(provider, scan, 1, signal), /size limit/);
  await assert.rejects(
    readMember(provider, { ...scan, revision: 'old' }, 1024, signal),
    /revision/,
  );
  const request = new AbortController();
  const delayed = {
    ...provider,
    async read() {
      request.abort();
      return new ArrayBuffer(0);
    },
  };
  await assert.rejects(readMember(delayed, scan, 1024, request.signal), { name: 'AbortError' });
});

test('local folder files preserve paths and revision and reject mismatched selections', async () => {
  function picked(path, text) {
    const file = new File([text], path.split('/').at(-1), { lastModified: 1 });
    Object.defineProperty(file, 'webkitRelativePath', { value: path });
    return file;
  }
  const description = picked('study/dataset_description.json', '{}');
  const sidecar = picked('study/sub-01/anat/sub-01_T1w.json', '{"EchoTime":0.001}');
  const provider = await folderProvider([description, sidecar], signal);
  assert.equal(provider.name, 'study');
  assert.deepEqual(
    (await provider.list('', signal)).members.map(({ path }) => path),
    ['dataset_description.json', 'sub-01'],
  );
  const [member] = (await provider.list('sub-01/anat', signal)).members;
  assert.match(new TextDecoder().decode(await provider.read(member, 32, signal)), /EchoTime/);
  await assert.rejects(provider.read(member, 1, signal), /size limit/);
  await assert.rejects(provider.read({ ...member, revision: 'old' }, 32, signal), /revision/);
  await assert.rejects(folderProvider([sidecar], signal), /dataset_description/);
  await assert.rejects(
    folderProvider([description, picked('other/README', '')], signal),
    /one BIDS dataset/,
  );
});

test('web inspection reports a changed selection and browsing retains duplicate physical members', async () => {
  const provider = syntheticProvider();
  const scan = (await provider.list(folder, signal)).members.find(({ path }) =>
    path.endsWith('.nii'),
  );
  const alternate = {
    ...provider,
    async list(path, abort) {
      const listing = await provider.list(path, abort);
      if (path !== folder) return listing;
      return {
        ...listing,
        members: [
          ...listing.members.filter((member) => member.id !== scan.id),
          { ...scan, revision: 'new' },
          { ...scan, id: 'copy', source: 'Alternate', revision: 'new' },
        ],
      };
    },
  };
  const dataset = new WebDataset(alternate);
  const directory = { ...dataset.root, relativePath: folder };
  const rows = await dataset.browser.children(directory);
  assert.equal(rows.filter(({ relativePath }) => relativePath === scan.path).length, 2);
  assert.deepEqual(
    rows
      .filter(({ relativePath }) => relativePath === scan.path)
      .map((row) => dataset.member(row).id),
    [scan.id, 'copy'],
  );
  const { result } = await dataset.inspect(scan, signal);
  assert.equal(result.status, 'unresolved');
  assert.match(result.issues.join(' '), /selected physical source changed/);
});
