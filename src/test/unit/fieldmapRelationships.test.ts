import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseJsonMetadata } from '../../core/metadata';
import type { DirectoryEntry } from '../../core/directory';
import type { InheritanceResult } from '../../core/inheritance';
import {
  resolveFieldmapRelationships,
  type FieldmapInventory,
  type FieldmapScan,
} from '../../core/fieldmapRelationships';

const signal = () => new AbortController().signal;
void test('targeted field-map resolution retains full recorded evidence without resolving other references', async () => {
  const selected = await scan(fmapPath, {
    IntendedFor: ['bids::' + boldPath, 'bids::sub-01/func/missing.nii.gz'],
    B0FieldIdentifier: 'group',
  });
  const target = await scan(boldPath, { B0FieldSource: 'group' });
  const all = await resolveFieldmapRelationships(selected, inventory([target]), signal());
  const only = await resolveFieldmapRelationships(selected, inventory([target]), signal(), {
    field: 'IntendedFor',
    reference: 'bids::' + boldPath,
  });
  assert.deepEqual(only.links, [all.links[0]]);
  assert.equal(
    only.links[0].recorded.field.value.valueText,
    JSON.stringify(['bids::' + boldPath, 'bids::sub-01/func/missing.nii.gz']),
  );
  assert.deepEqual(
    (
      await resolveFieldmapRelationships(selected, inventory([target]), signal(), {
        field: 'B0FieldSource',
        reference: 'missing',
      })
    ).links,
    [],
  );
});
const fmapPath = 'sub-01/ses-01/fmap/sub-01_ses-01_dir-AP_epi.nii.gz';
const boldPath = 'sub-01/ses-02/func/sub-01_ses-02_task-rest_bold.nii.gz';
async function scan(
  path: string,
  value: unknown = {},
  root = '',
  source = 'loose',
): Promise<FieldmapScan> {
  const entry: DirectoryEntry = {
    datasetUri: 'file:///study',
    uri: `file:///study/${source}/${path}`,
    relativePath: path,
    name: path.split('/').at(-1)!,
    kind: 'file',
    ...(source === 'loose'
      ? {}
      : {
          archive: {
            sourceUri: `file:///study/${source}`,
            containerPath: source,
            memberPath: path,
            format: source.endsWith('.tar')
              ? ('tar' as const)
              : source.endsWith('.sqfs')
                ? ('squashfs' as const)
                : undefined,
            memberIndex: 0,
          },
        }),
  };
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const sidecar = {
    ...entry,
    uri: entry.uri.replace(/\.nii\.gz$/, '.json'),
    name: entry.name.replace(/\.nii\.gz$/, '.json'),
  };
  const parsed = await parseJsonMetadata(
    {
      sourceUri: sidecar.uri,
      text,
      revision: { size: text.length, modifiedAt: 1 },
      capturedAt: 'captured',
    },
    signal(),
  );
  const metadata: InheritanceResult = {
    target: entry,
    coverage: 'complete',
    status: 'resolved',
    issues: [],
    related: [],
    fields: parsed.fields.map((value) => ({ key: value.key, value, history: [value] })),
    sources: [{ entry: sidecar, level: path.split('/').slice(0, -1).join('/'), metadata: parsed }],
  };
  return { entry, root, metadata };
}
const inventory = (
  scans: readonly FieldmapScan[],
  coverage: FieldmapInventory['coverage'] = 'complete',
): FieldmapInventory => ({ scans, coverage });
const resolve = (
  selected: FieldmapScan,
  scans: readonly FieldmapScan[],
  coverage: FieldmapInventory['coverage'] = 'complete',
) => resolveFieldmapRelationships(selected, inventory(scans, coverage), signal());

void test('IntendedFor resolves current-dataset URIs and legacy participant-relative paths without rewriting evidence', async () => {
  const selected = await scan(fmapPath, {
    IntendedFor: [`bids::${boldPath}`, boldPath.slice('sub-01/'.length), `bids::${boldPath}`],
  });
  const target = await scan(boldPath);
  const before = JSON.stringify([selected, target]);
  const result = await resolve(selected, [target]);
  assert.deepEqual(
    result.links.map((link) => [link.status, link.path]),
    [
      ['resolved', boldPath],
      ['resolved', boldPath],
    ],
  );
  assert.equal(result.links[0].recorded.field.value.pointer, '/IntendedFor');
  assert.equal(result.links[0].recorded.sources[0].metadata?.snapshot.capturedAt, 'captured');
  assert.deepEqual(result.links[0].recorded.sources[0].metadata?.snapshot.revision, {
    size: JSON.stringify({
      IntendedFor: [`bids::${boldPath}`, boldPath.slice(7), `bids::${boldPath}`],
    }).length,
    modifiedAt: 1,
  });
  assert.equal(result.links[0].candidates[0].entry, target.entry);
  assert.equal(JSON.stringify([selected, target]), before);
});

void test('logical targets retain distinct loose/ZIP/tar/SquashFS sources and duplicate-member ordinals', async () => {
  const selected = await scan(fmapPath, { IntendedFor: `bids::${boldPath}` });
  const targets = await Promise.all(
    ['loose', 'subjects.zip', 'study.tar', 'part.sqfs'].map((source) =>
      scan(boldPath, {}, '', source),
    ),
  );
  const duplicate = {
    ...targets[1],
    entry: { ...targets[1].entry, archive: { ...targets[1].entry.archive!, memberIndex: 2 } },
  };
  const result = await resolve(selected, [...targets, duplicate, targets[0]]);
  assert.equal(result.links[0].status, 'ambiguous');
  assert.equal(result.links[0].candidates.length, 5);
  assert.equal(result.links[0].candidates.at(-1)?.entry.archive?.memberIndex, 2);
});

void test('B0 identifiers connect multiple estimator images and consumers within a participant across sessions', async () => {
  const source = await scan(fmapPath, {
    B0FieldIdentifier: ['pair', 'alternate'],
    B0FieldSource: 'pair',
  });
  const pa = await scan(fmapPath.replace('dir-AP', 'dir-PA'), { B0FieldIdentifier: 'pair' });
  const target = await scan(boldPath, { B0FieldSource: ['pair', 'alternate'] });
  const stranger = await scan(boldPath.replaceAll('sub-01', 'sub-02'), {
    B0FieldSource: 'pair',
    B0FieldIdentifier: 'pair',
  });
  const otherDataset = { ...target, entry: { ...target.entry, datasetUri: 'file:///other' } };
  const otherRoot = { ...target, root: 'derivatives/other' };
  const result = await resolve(source, [source, pa, target, stranger, otherDataset, otherRoot]);
  const outward = result.links.filter((link) => link.field === 'B0FieldIdentifier');
  assert.deepEqual(
    outward.map((link) => link.status),
    ['resolved', 'resolved'],
  );
  assert.deepEqual(
    outward[0].candidates.map((c) => c.entry.relativePath),
    [fmapPath, boldPath],
  );
  const inward = result.links.find((link) => link.field === 'B0FieldSource')!;
  assert.equal(inward.status, 'resolved');
  assert.deepEqual(
    inward.candidates.map((c) => c.entry.relativePath),
    [fmapPath, pa.entry.relativePath],
  );
  assert.equal(inward.candidates[0].evidence?.field.value.pointer, '/B0FieldIdentifier');
  const fromTarget = await resolve(target, [source, pa, target]);
  assert.equal(fromTarget.links[0].candidates.length, 2);
});

void test('B0 duplicate physical choices stay ambiguous rather than becoming extra estimator images', async () => {
  const selected = await scan(boldPath, { B0FieldSource: 'pair' });
  const variants = await Promise.all(
    ['one.zip', 'two.tar'].map((source) =>
      scan(fmapPath, { B0FieldIdentifier: 'pair' }, '', source),
    ),
  );
  assert.equal((await resolve(selected, variants)).links[0].status, 'ambiguous');
});

void test('modern and legacy links respect an explicit nested or derivative dataset root', async () => {
  for (const root of ['rawbids', 'derivatives/pipeline']) {
    const selected = await scan(
      `${root}/${fmapPath}`,
      { IntendedFor: [`bids::${boldPath}`, boldPath.slice(7)], B0FieldIdentifier: 'pair' },
      root,
    );
    const target = await scan(`${root}/${boldPath}`, { B0FieldSource: 'pair' }, root);
    const outside = await scan(boldPath, { B0FieldSource: 'pair' });
    const links = (await resolve(selected, [target, outside])).links;
    assert.deepEqual(
      links.map((link) => link.status),
      ['resolved', 'resolved', 'resolved'],
    );
    assert.ok(links.every((link) => link.candidates[0].entry === target.entry));
  }
});

void test('known matches remain candidates but incomplete, unknown and failed inventories do not imply absence', async () => {
  const selected = await scan(fmapPath, { IntendedFor: `bids::${boldPath}` });
  const target = await scan(boldPath);
  for (const coverage of ['partial', 'unknown', 'failed'] as const) {
    for (const scans of [[], [target]]) {
      const link = (await resolve(selected, scans, coverage)).links[0];
      assert.equal(link.status, coverage === 'failed' ? 'unreadable' : 'unchecked');
      assert.equal(link.candidates.length, scans.length);
    }
  }
  assert.equal((await resolve(selected, [])).links[0].status, 'missing');
});

void test('unreadable/symlink targets and unavailable or mismatched metadata are not missing B0 associations', async () => {
  const intended = await scan(fmapPath, { IntendedFor: `bids::${boldPath}` });
  const target = await scan(boldPath, { B0FieldSource: 'pair' });
  for (const bad of [
    { ...target, error: 'read failed' },
    { ...target, entry: { ...target.entry, kind: 'symlink' as const } },
    {
      ...target,
      entry: {
        ...target.entry,
        archive: {
          sourceUri: 'archive',
          containerPath: 'archive',
          memberPath: boldPath,
          unreadable: true as const,
        },
      },
    },
  ])
    assert.equal((await resolve(intended, [bad])).links[0].status, 'unreadable');
  const selected = await scan(fmapPath, { B0FieldIdentifier: 'pair' });
  for (const bad of [
    { ...target, metadata: undefined },
    { ...target, metadata: { ...target.metadata!, status: 'unresolved' as const } },
    { ...target, metadata: { ...target.metadata!, coverage: 'incomplete' as const } },
    { ...target, metadata: { ...target.metadata!, target: { ...target.entry, uri: 'changed' } } },
  ])
    assert.equal((await resolve(selected, [bad])).links[0].status, 'unchecked');
  const broken = await scan(boldPath, { B0FieldSource: 10 });
  assert.equal((await resolve(selected, [broken])).links[0].status, 'unreadable');
  assert.equal((await resolve(selected, [await scan(boldPath)])).links[0].status, 'missing');
});

void test('invalid field values are reported with the original evidence, not coerced or partially applied', async () => {
  for (const value of [
    null,
    1,
    true,
    {},
    ['good', 1],
    '',
    'x'.repeat(4097),
    'x\u0000',
    Array.from({ length: 257 }, () => 'x'),
  ]) {
    const selected = await scan(fmapPath, { IntendedFor: value });
    const result = await resolve(selected, []);
    assert.equal(result.links[0].status, 'invalid');
  }
  const duplicated = await scan(fmapPath, '{"IntendedFor":"x","IntendedFor":"y"}');
  assert.equal((await resolve(duplicated, [])).links[0].status, 'invalid');
  const large = await scan(fmapPath, { IntendedFor: 'x'.repeat(66000) });
  assert.equal((await resolve(large, [])).links[0].status, 'invalid');
  const good = await scan(fmapPath, { IntendedFor: 'x' });
  const badField = {
    ...good.metadata!.fields[0],
    value: { ...good.metadata!.fields[0].value, valueText: '[' },
  };
  assert.equal(
    (await resolve({ ...good, metadata: { ...good.metadata!, fields: [badField] } }, [])).links[0]
      .status,
    'invalid',
  );
  assert.deepEqual((await resolve(await scan(fmapPath, { IntendedFor: [] }), [])).links, []);
});

void test('path references refuse traversal, absolute paths, encodings, schemes and query/fragment suffixes', async () => {
  for (const reference of [
    '../func/a.nii',
    '/etc/passwd',
    'C:\\data\\a.nii',
    'https://example/a.nii',
    'bids::/sub-01/a.nii',
    'bids::sub-01/../a.nii',
    'bids::sub-01/%2e%2e/a.nii',
    'bids::sub-01/a.nii?x',
    'bids::sub-01/a.nii#x',
  ]) {
    const selected = await scan(fmapPath, { IntendedFor: reference });
    assert.equal((await resolve(selected, [])).links[0].status, 'invalid', reference);
  }
  assert.equal(
    (await resolve(await scan(fmapPath, { IntendedFor: 'bids:external:sub-01/a.nii' }), []))
      .links[0].status,
    'unsupported',
  );
  const anonymous = await scan('fmap/acq-test_epi.nii', {
    IntendedFor: 'func/task-rest_bold.nii',
    B0FieldIdentifier: 'pair',
  });
  assert.deepEqual(
    (await resolve(anonymous, [])).links.map((link) => link.status),
    ['unsupported', 'unsupported'],
  );
});

void test('selected metadata must be usable and physically match; empty unrelated metadata creates no links', async () => {
  const selected = await scan(fmapPath, { B0FieldSource: 'pair' });
  const broken = [
    { ...selected, metadata: undefined },
    { ...selected, error: 'failed' },
    { ...selected, metadata: { ...selected.metadata!, status: 'unresolved' as const } },
    { ...selected, metadata: { ...selected.metadata!, coverage: 'incomplete' as const } },
    {
      ...selected,
      metadata: { ...selected.metadata!, target: { ...selected.entry, datasetUri: 'other' } },
    },
    {
      ...selected,
      metadata: { ...selected.metadata!, target: { ...selected.entry, relativePath: 'different' } },
    },
    {
      ...selected,
      metadata: { ...selected.metadata!, target: { ...selected.entry, uri: 'changed' } },
    },
  ];
  for (const item of broken) {
    const result = await resolve(item, []);
    assert.equal(result.links.length, 0);
    assert.equal(result.issues.length, 1);
  }
  assert.deepEqual((await resolve(await scan(fmapPath, { EchoTime: 0.01 }), [])).links, []);
});

void test('candidate paths and identity are exact; non-images are not navigation targets', async () => {
  const target = await scan(boldPath, { B0FieldSource: 'pair' });
  const selected = await scan(fmapPath, { B0FieldIdentifier: 'pair' });
  const text = { ...target, entry: { ...target.entry, name: 'sub-01_events.tsv' } };
  assert.equal((await resolve(selected, [text])).links[0].status, 'missing');
  assert.equal(
    (
      await resolve(selected, [
        {
          ...target,
          root: '',
          entry: { ...target.entry, relativePath: 'sub-02/func/sub-01_task-rest_bold.nii.gz' },
        },
      ])
    ).links[0].status,
    'missing',
  );
});

void test('bounded inventories reject excess records and cancellation stops before and during work', async () => {
  const selected = await scan(fmapPath, { B0FieldIdentifier: 'pair' });
  await assert.rejects(
    resolve(
      selected,
      Array.from({ length: 10001 }, () => selected),
    ),
    /10,000/,
  );
  await assert.rejects(resolveFieldmapRelationships(selected, inventory([]), AbortSignal.abort()), {
    name: 'AbortError',
  });
  const abort = new AbortController();
  const promise = resolveFieldmapRelationships(
    selected,
    inventory(Array.from({ length: 1000 }, () => selected)),
    abort.signal,
  );
  setImmediate(() => abort.abort());
  await assert.rejects(promise, { name: 'AbortError' });
  await assert.rejects(resolve({ ...selected, root: '../bad' }, []), /Unsafe/);
  await assert.rejects(resolve({ ...selected, root: 'different' }, []), /outside/);
});

void test('coverage is scoped: a complete session is not a complete participant or dataset', async () => {
  const selected = await scan(fmapPath, {
    IntendedFor: `bids::${boldPath}`,
    B0FieldIdentifier: 'pair',
  });
  const target = await scan(boldPath, { B0FieldSource: 'pair' });
  const session = await resolveFieldmapRelationships(
    selected,
    { scans: [target], coverage: 'complete', scope: 'sub-01/ses-02' },
    signal(),
  );
  assert.deepEqual(
    session.links.map((link) => link.status),
    ['resolved', 'unchecked'],
  );
  const participant = await resolveFieldmapRelationships(
    selected,
    { scans: [target], coverage: 'complete', scope: 'sub-01' },
    signal(),
  );
  assert.deepEqual(
    participant.links.map((link) => link.status),
    ['resolved', 'resolved'],
  );
  const outside = await resolveFieldmapRelationships(
    selected,
    { scans: [], coverage: 'complete', scope: 'sub-02' },
    signal(),
  );
  assert.deepEqual(
    outside.links.map((link) => link.status),
    ['unchecked', 'unchecked'],
  );
  const nested = await scan('raw/' + fmapPath, { B0FieldIdentifier: 'pair' }, 'raw');
  await assert.rejects(
    resolveFieldmapRelationships(nested, { scans: [], coverage: 'complete', scope: '' }, signal()),
    /coverage crosses/,
  );
});
