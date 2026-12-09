import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DirectoryEntry } from '../../core/directory';
import { collectFieldmapNavigation } from '../../sources/fieldmapNavigation';
import { LogicalDirectorySource } from '../../sources/logicalDirectory';
import type { LogicalMetadataSource } from '../../sources/logicalInheritance';
import { zipFixture } from '../zipFixture';
import { tarFixture, tarRecord } from '../tarFixture';
import { squashfsFiles } from '../squashfsFixture';

const abort = () => new AbortController().signal;
const mapPath = 'sub-01/fmap/sub-01_phasediff.nii';
const scanPath = 'sub-01/func/sub-01_task-rest_bold.nii';
async function fixture(run: (folder: string) => Promise<void>) {
  const folder = await mkdtemp(join(tmpdir(), 'bids-fieldmaps-'));
  try {
    await run(folder);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
async function put(folder: string, name: string, text: string) {
  await mkdir(dirname(join(folder, name)), { recursive: true });
  await writeFile(join(folder, name), text);
}
async function entry(source: LogicalMetadataSource, folder: string, path: string) {
  let current = await source.root(pathToFileURL(folder).toString());
  for (const name of path.split('/'))
    current = (await source.children(current, abort())).find((row) => row.name === name)!;
  assert.ok(current, path);
  return current;
}
async function study(
  folder: string,
  metadata = '{"IntendedFor":"func/sub-01_task-rest_bold.nii","B0FieldIdentifier":"pepolar"}',
) {
  await put(folder, 'dataset_description.json', '{"Name":"Synthetic study"}');
  await put(folder, mapPath, 'map');
  await put(folder, mapPath.replace('.nii', '.json'), metadata);
  await put(folder, scanPath, 'scan');
  await put(folder, scanPath.replace('.nii', '.json'), '{"B0FieldSource":"pepolar"}');
}
function wrap(
  source: LogicalDirectorySource,
  children: LogicalMetadataSource['children'],
): LogicalMetadataSource {
  return { root: (uri) => source.root(uri), revision: (row) => source.revision(row), children };
}

for (const format of ['loose', 'zip', 'tar', 'squashfs'])
  void test(`${format}: host inventories resolve recorded links and guard metadata/image revisions`, async () => {
    await fixture(async (folder) => {
      await study(folder);
      if (format !== 'loose' && format !== 'squashfs') {
        const files = [
          { name: mapPath, text: 'map' },
          {
            name: mapPath.replace('.nii', '.json'),
            text: '{"IntendedFor":"bids::sub-01/func/sub-01_task-rest_bold.nii","B0FieldIdentifier":"pepolar"}',
          },
          { name: scanPath, text: 'scan' },
          { name: scanPath.replace('.nii', '.json'), text: '{"B0FieldSource":"pepolar"}' },
        ];
        await rm(join(folder, 'sub-01'), { recursive: true });
        await put(folder, `dataset.${format === 'squashfs' ? 'sqfs' : format}`, '');
        await writeFile(
          join(folder, `dataset.${format === 'squashfs' ? 'sqfs' : format}`),
          format === 'zip'
            ? zipFixture(files)
            : format === 'tar'
              ? tarFixture(...files.map(({ name, text }) => tarRecord(name, Buffer.from(text))))
              : squashfsFiles(files),
        );
      }
      if (format === 'squashfs') {
        for (const path of [mapPath, scanPath]) {
          const { readFile } = await import('node:fs/promises');
          const files = await Promise.all(
            [path, path.replace('.nii', '.json')].map(async (name) => ({
              name: name.split('/').at(-1)!,
              text: await readFile(join(folder, name), 'utf8'),
            })),
          );
          for (const name of [path, path.replace('.nii', '.json')]) await rm(join(folder, name));
          await writeFile(
            join(folder, dirname(path), 'scans.sqfs'),
            squashfsFiles(files.sort((a, b) => a.name.localeCompare(b.name))),
          );
        }
      }
      const source = new LogicalDirectorySource();
      const selected = await entry(source, folder, mapPath);
      const result = await collectFieldmapNavigation(source, selected, abort());
      assert.deepEqual(
        result.links.map((link) => [
          link.field,
          link.status,
          link.candidates[0]?.entry.relativePath,
        ]),
        [
          ['IntendedFor', 'resolved', scanPath],
          ['B0FieldIdentifier', 'resolved', scanPath],
        ],
      );
      assert.equal(result.links[0].recorded.sources.length, 1);
      await result.verify();
      if (format === 'loose') await put(folder, scanPath, 'changed scan bytes');
      else
        await writeFile(
          format === 'squashfs'
            ? join(folder, dirname(scanPath), 'scans.sqfs')
            : join(folder, `dataset.${format}`),
          'changed archive',
        );
      await assert.rejects(result.verify(), /changed|source|archive/i);
    });
  });

void test('exact paths cross participants, retain duplicate physical sources, and do not cross nested datasets', async () => {
  await fixture(async (folder) => {
    await study(
      folder,
      '{"IntendedFor":["bids::sub-02/func/sub-02_task-rest_bold.nii","bids::sub-03/func/sub-03_task-rest_bold.nii","bids:external:sub-01/func/scan.nii","../escape.nii"]}',
    );
    const target = 'sub-02/func/sub-02_task-rest_bold.nii';
    await put(folder, target, 'scan');
    await writeFile(
      join(folder, 'sub-02.zip'),
      zipFixture([{ name: target, text: 'duplicate scan' }]),
    );
    await put(folder, 'sub-03/dataset_description.json', '{}');
    await put(folder, 'sub-03/func/sub-03_task-rest_bold.nii', 'nested');
    const source = new LogicalDirectorySource();
    const result = await collectFieldmapNavigation(
      source,
      await entry(source, folder, mapPath),
      abort(),
    );
    assert.deepEqual(
      result.links.map((link) => link.status),
      ['ambiguous', 'unchecked', 'unsupported', 'invalid'],
    );
    assert.equal(result.links[0].candidates.length, 2);
    assert.notEqual(
      result.links[0].candidates[0].entry.archive,
      result.links[0].candidates[1].entry.archive,
    );
  });
});

void test('missing references, empty metadata, and cancelled collection remain explicit', async () => {
  await fixture(async (folder) => {
    await study(folder, '{"IntendedFor":"func/missing.nii"}');
    const source = new LogicalDirectorySource();
    const selected = await entry(source, folder, mapPath);
    assert.equal(
      (await collectFieldmapNavigation(source, selected, abort())).links[0].status,
      'missing',
    );
    await put(folder, mapPath.replace('.nii', '.json'), '{}');
    assert.deepEqual((await collectFieldmapNavigation(source, selected, abort())).links, []);
    await assert.rejects(collectFieldmapNavigation(source, selected, AbortSignal.abort()), {
      name: 'AbortError',
    });
    await put(folder, mapPath.replace('.nii', '.json'), '{"IntendedFor":"func/x/y.nii"}');
    assert.equal(
      (await collectFieldmapNavigation(source, selected, abort())).links[0].status,
      'unchecked',
    );
  });
});

void test('partial pages, unreadable branches, and stale metadata never claim complete search', async () => {
  await fixture(async (folder) => {
    await study(folder);
    const source = new LogicalDirectorySource();
    const selected = await entry(source, folder, mapPath);
    for (const failure of ['page', 'read', 'deferred', 'symlink', 'metadata']) {
      let count = 0;
      const partial = wrap(source, async (directory, signal, track) => {
        const rows = await source.children(directory, signal, track);
        if (directory.relativePath === 'sub-01/func') {
          if (failure === 'read') throw new Error('fixture unreadable');
          const extra: DirectoryEntry = {
            ...directory,
            name: 'extra',
            logical: undefined,
            relativePath: failure === 'deferred' ? 'opaque.zip' : directory.relativePath + '/extra',
            ...(failure === 'page'
              ? { paging: { page: 1, failures: 0, next: () => Promise.resolve([]) } }
              : failure === 'symlink'
                ? { kind: 'symlink' as const }
                : failure === 'deferred'
                  ? {
                      archive: {
                        sourceUri: directory.uri,
                        containerPath: 'extra.zip',
                        memberPath: '',
                      },
                    }
                  : {}),
          };
          if (failure !== 'metadata') return [...rows, extra];
          count++;
          if (count > 1) return rows.filter((row) => !row.name.endsWith('.json'));
        }
        return rows;
      });
      const result = await collectFieldmapNavigation(partial, selected, abort());
      if (failure === 'read') assert.equal(result.links[0].status, 'unreadable');
      else if (failure !== 'symlink' && failure !== 'metadata')
        assert.equal(result.links[0].status, 'unchecked', failure);
      assert.equal(
        result.links[1].status,
        failure === 'metadata' ? 'missing' : 'unchecked',
        failure,
      );
    }
    const result = await collectFieldmapNavigation(source, selected, abort());
    await put(folder, mapPath.replace('.nii', '.json'), '{"IntendedFor":"func/changed.nii"}');
    await assert.rejects(result.verify(), /changed/);
  });
});

void test('bounded inventories keep known matches, skip nested datasets and support mid-search cancellation', async () => {
  await fixture(async (folder) => {
    await study(folder);
    await put(folder, 'sub-01/nested/dataset_description.json', '{}');
    await put(folder, 'sub-01/nested/sub-01_bold.nii', 'nested scan');
    const source = new LogicalDirectorySource();
    const selected = await entry(source, folder, mapPath);
    const scoped = await collectFieldmapNavigation(source, selected, abort());
    assert.equal(scoped.links[1].status, 'resolved');
    assert.equal(scoped.links[1].candidates.length, 1);
    const controller = new AbortController();
    const cancelled = wrap(source, (directory, signal, track) => {
      if (directory.relativePath === 'sub-01/func') controller.abort();
      return source.children(directory, signal, track);
    });
    await assert.rejects(collectFieldmapNavigation(cancelled, selected, controller.signal), {
      name: 'AbortError',
    });
    // Synthetic logical directories exercise traversal bounds without thousands of files on disk.
    let count = 0;
    const bounded = wrap(source, async (directory, signal, track) => {
      const rows = await source.children(directory, signal, track);
      if (directory.relativePath.startsWith('sub-01/func')) {
        count++;
        return [
          ...rows.filter((row) => row.kind === 'file'),
          {
            ...directory,
            name: 'next',
            relativePath: directory.relativePath + '/next',
          },
        ];
      }
      return rows;
    });
    const limited = await collectFieldmapNavigation(bounded, selected, abort());
    assert.ok(count > 100);
    assert.equal(limited.links[1].status, 'unchecked');
    assert.match(limited.issues.join(' '), /2,048-listing limit/);
    assert.ok(limited.links[1].candidates.length > 0);
  });
});

void test('participant scan limit retains 512 choices and marks the remainder unchecked', async () => {
  await fixture(async (folder) => {
    await put(folder, 'dataset_description.json', '{}');
    await put(folder, 'sub-01/sub-01_phasediff.nii', 'map');
    await put(folder, 'sub-01/sub-01_phasediff.json', '{"B0FieldIdentifier":"group"}');
    await put(folder, 'sub-01/sub-01_bold.nii', 'scan');
    await put(folder, 'sub-01/sub-01_bold.json', '{"B0FieldSource":"group"}');
    const source = new LogicalDirectorySource();
    const selected = await entry(source, folder, 'sub-01/sub-01_phasediff.nii');
    const many = wrap(source, async (directory, signal, track) => {
      const rows = await source.children(directory, signal, track);
      if (directory.relativePath !== 'sub-01') return rows;
      const template = rows.find((row) => row.name === 'sub-01_bold.nii')!;
      return [
        ...rows.filter((row) => row !== template),
        ...Array.from({ length: 513 }, (_, index) => {
          const name = `sub-01_run-${index}_bold.nii`;
          return { ...template, name, relativePath: 'sub-01/' + name };
        }),
      ];
    });
    let revisionReads = 0;
    const tracked = {
      ...many,
      revision: (entry: DirectoryEntry) => {
        revisionReads++;
        return source.revision(entry);
      },
    };
    const result = await collectFieldmapNavigation(tracked, selected, abort());
    assert.equal(result.links[0].status, 'unchecked');
    // The selected field map also consumes one snapshot slot.
    assert.equal(result.links[0].candidates.length, 511);
    await result.verify();
    assert.ok(
      revisionReads < 32,
      `Aliased physical resources should not require ${revisionReads} revision reads`,
    );
  });
});
