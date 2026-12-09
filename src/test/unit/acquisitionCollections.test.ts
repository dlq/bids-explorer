import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acquisitionCollection,
  groupVariantCollections,
  projectAcquisitionRows,
  type Acquisition,
} from '../../core/acquisitions';
import { isRecognizedBidsEntry, type DirectoryEntry } from '../../core/directory';
import { displayEntryLabel } from '../../core/treeDescriptions';
const signal = () => new AbortController().signal;
const file = (name: string, parent = 'sub-01/anat'): DirectoryEntry =>
  Object.freeze({
    name,
    relativePath: `${parent}/${name}`,
    uri: `file:///study/${parent}/${name}`,
    datasetUri: 'file:///study',
    kind: 'file',
  });
const families = [
  [
    'VFA',
    'flip',
    ['02', '10'],
    'Variable flip angle',
    ['Flip angle index 02', 'Flip angle index 10'],
  ],
  [
    'IRT1',
    'inv',
    ['02', '10'],
    'Inversion recovery T1',
    ['Inversion index 02', 'Inversion index 10'],
  ],
  ['MTR', 'mt', ['off', 'on'], 'Magnetization transfer ratio', ['MT off', 'MT on']],
] as const;
function resources(rows: readonly (DirectoryEntry | Acquisition)[]): DirectoryEntry[] {
  return rows.flatMap((row) =>
    'image' in row
      ? [
          ...row.members,
          ...(acquisitionCollection(row)
            ? resources(acquisitionCollection(row)!.variants)
            : [row.image]),
        ]
      : [row],
  );
}
for (const [suffix, entity, values, label, labels] of families) {
  void test(`${suffix} collection orders exact variants, keeps shared and original JSON, and preserves every source`, async () => {
    const names = values.map((value) => `sub-01_${entity}-${value}_${suffix}`);
    const entries = [
      file(names[1] + '.nii.gz'),
      file(names[0] + '.nii'),
      file(names[0] + '.json'),
      file(`sub-01_${suffix}.json`),
    ];
    const rows = await projectAcquisitionRows(entries, true, signal());
    assert.equal(rows.length, 1);
    const row = rows[0];
    assert.ok('image' in row);
    const collection = acquisitionCollection(row)!;
    assert.equal(collection.entity, entity);
    assert.equal(displayEntryLabel(row.image), label);
    assert.deepEqual(collection.variants.map(collection.variantLabel), labels);
    assert.deepEqual(row.members, [entries[3]]);
    assert.deepEqual(
      collection.variants.map((v) => v.members),
      [[entries[2]], []],
    );
    assert.deepEqual(new Set(resources(rows)), new Set(entries));
    for (const entry of entries) assert.equal(isRecognizedBidsEntry(entry), true);
    const partial = await projectAcquisitionRows(entries, false, signal());
    assert.ok(partial.every((row) => !('image' in row)));
    assert.deepEqual(new Set(partial), new Set(entries));
    assert.deepEqual(
      await groupVariantCollections(rows, signal()),
      rows,
      'Reprojection does not nest a collection',
    );
    assert.equal(acquisitionCollection({ image: entries[0], members: [] }), undefined);
  });
}

void test('collection boundaries preserve tasks, runs, parts, echoes, pipelines, subjects, sessions and datasets', async () => {
  const a = file('sub-01_flip-1_VFA.nii');
  for (const b of [
    file('sub-01_run-2_flip-2_VFA.nii'),
    file('sub-01_task-test_flip-2_VFA.nii'),
    file('sub-01_acq-other_flip-2_VFA.nii'),
    file('sub-01_space-other_flip-2_VFA.nii'),
    file('sub-01_echo-2_flip-2_VFA.nii'),
    file('sub-01_part-mag_flip-2_VFA.nii'),
    file('sub-01_flip-2_VFA.nii', 'sub-01/ses-02/anat'),
    file('sub-02_flip-2_VFA.nii', 'sub-02/anat'),
    file('sub-01_flip-2_VFA.nii', 'derivatives/pipeline/sub-01/anat'),
    { ...file('sub-01_flip-2_VFA.nii'), datasetUri: 'file:///other' },
    file('sub-01_flip-2_T1w.nii'),
  ]) {
    const rows = await projectAcquisitionRows([a, b], true, signal());
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => 'image' in row && !acquisitionCollection(row)));
  }
});

void test('duplicate indices and physical image conflicts stay separate; malformed variants cannot be hidden', async () => {
  const a = file('sub-01_flip-1_VFA.nii');
  const b = file('sub-01_flip-2_VFA.nii');
  for (const extra of [
    file('sub-01_flip-01_VFA.nii'),
    file('sub-01_flip-1_VFA.nii.gz'),
    file('sub-01_flip-custom_VFA.nii'),
    file('sub-01_VFA.nii'),
    {
      ...a,
      uri: 'file:///other/sub-01_flip-1_VFA.nii',
      archive: {
        sourceUri: 'file:///scans.zip',
        containerPath: 'scans.zip',
        memberPath: a.relativePath,
        memberIndex: 4,
      },
    },
    { ...b, logical: { kind: 'resource' as const, conflict: true, sources: [] } },
    file('sub-01_unknown_VFA.nii'),
  ]) {
    const rows = await projectAcquisitionRows([a, b, extra], true, signal());
    assert.ok(rows.every((row) => !('image' in row) || !acquisitionCollection(row)));
    assert.deepEqual(new Set(resources(rows)), new Set([a, b, extra]));
  }
  const invalidMT = ['off', 'on', 'yes'].map((value) => file(`sub-01_mt-${value}_MTR.nii`));
  const rows = await projectAcquisitionRows(invalidMT, true, signal());
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => !('image' in row) || !acquisitionCollection(row)));
});

void test('mixed physical formats preserve member ordinals and ambiguous JSON without choosing metadata', async () => {
  const entries = ['zip', 'tar', 'squashfs'].map((format, index) => {
    const entry = file(`sub-01_flip-${index + 1}_VFA.nii`);
    return {
      ...entry,
      archive: {
        ...(format === 'zip' ? {} : { format: format as 'tar' | 'squashfs' }),
        sourceUri: `file:///source.${format}`,
        containerPath: `source.${format}`,
        memberPath: entry.relativePath,
        memberIndex: index,
      },
    };
  });
  const shared = file('sub-01_VFA.json');
  const duplicate = { ...shared, uri: 'file:///other/sub-01_VFA.json' };
  const rows = await projectAcquisitionRows([...entries, shared, duplicate], true, signal());
  assert.equal(rows.length, 1);
  assert.ok('image' in rows[0]);
  assert.deepEqual(rows[0].members, [shared, duplicate]);
  assert.deepEqual(
    acquisitionCollection(rows[0])!.variants.map((row) => row.image),
    entries,
  );
});

void test('unselected multi-axis families remain individual acquisitions and echo grouping is preserved', async () => {
  for (const suffix of ['MP2RAGE', 'MTS', 'MPM', 'T1w']) {
    const rows = await projectAcquisitionRows(
      [
        file(`sub-01_flip-1_inv-1_mt-off_${suffix}.nii`),
        file(`sub-01_flip-2_inv-2_mt-on_${suffix}.nii`),
      ],
      true,
      signal(),
    );
    assert.equal(rows.length, 2);
    assert.ok(rows.every((row) => 'image' in row && !acquisitionCollection(row)));
  }
  const rows = await projectAcquisitionRows(
    [file('sub-01_echo-10_flip-1_VFA.nii'), file('sub-01_echo-2_flip-1_VFA.nii')],
    true,
    signal(),
  );
  assert.equal(rows.length, 1);
  assert.ok('image' in rows[0]);
  assert.equal(acquisitionCollection(rows[0])!.entity, 'echo');
  assert.deepEqual(
    acquisitionCollection(rows[0])!.variants.map(acquisitionCollection(rows[0])!.variantLabel),
    ['Echo 2', 'Echo 10'],
  );
  await assert.rejects(
    groupVariantCollections([file('sub-01_flip-1_VFA.nii')], AbortSignal.abort()),
    { name: 'AbortError' },
  );
  assert.deepEqual(await groupVariantCollections([], signal()), []);
});

void test('VFA flip collections keep echo and magnitude/phase distinctions outside the collection', async () => {
  const entries = ['mag', 'phase'].flatMap((part) =>
    ['1', '2'].flatMap((echo) =>
      ['02', '10'].map((flip) => file(`sub-01_echo-${echo}_flip-${flip}_part-${part}_VFA.nii`)),
    ),
  );
  const rows = await projectAcquisitionRows(entries, true, signal());
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.ok('image' in row);
    const collection = acquisitionCollection(row)!;
    assert.equal(collection.entity, 'flip');
    assert.equal(collection.variants.length, 2);
    assert.ok(collection.variants.every((variant) => !acquisitionCollection(variant)));
    assert.deepEqual(collection.variants.map(collection.variantLabel), [
      'Flip angle index 02',
      'Flip angle index 10',
    ]);
  }
  assert.deepEqual(new Set(resources(rows)), new Set(entries));
});
