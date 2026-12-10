import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import * as vscode from 'vscode';
import { extensionId } from '../extensionId';
import { niftiFixture } from '../niftiFixture';
import { zipFixture } from '../zipFixture';
import { tarFixture, tarRecord } from '../tarFixture';
import { squashfsFiles } from '../squashfsFixture';
import { loadLogicalInheritance } from '../../sources/logicalInheritance';
import type { DirectoryEntry } from '../../core/directory';
import type { DatasetTreeProvider, EntryElement, TreeElement } from '../../ui/datasetTreeProvider';
const families = [
  {
    suffix: 'VFA',
    entity: 'flip',
    values: ['02', '10'],
    label: 'Variable flip angle',
    variants: ['Flip angle index 02', 'Flip angle index 10'],
  },
  {
    suffix: 'IRT1',
    entity: 'inv',
    values: ['02', '10'],
    label: 'Inversion recovery T1',
    variants: ['Inversion index 02', 'Inversion index 10'],
  },
  {
    suffix: 'MTR',
    entity: 'mt',
    values: ['off', 'on'],
    label: 'Magnetization transfer ratio',
    variants: ['MT off', 'MT on'],
  },
];
suite('Additional acquisition collections', () => {
  for (const format of ['loose', 'zip', 'tar', 'squashfs', 'mixed'])
    for (const sessions of [false, true])
      test(`${format} ${sessions ? 'multisession' : 'sessionless'} collections preserve variants, parents, metadata and source bytes`, async function () {
        this.timeout(30000);
        const { provider } = await vscode.extensions
          .getExtension<{ provider: DatasetTreeProvider }>(extensionId)!
          .activate();
        const folder = await mkdtemp(join(tmpdir(), 'bids-collections-'));
        let root: DirectoryEntry | undefined;
        try {
          await writeFile(join(folder, 'dataset_description.json'), '{}');
          const original = new Map<string, Buffer>();
          for (const session of sessions ? ['01', '02'] : ['']) {
            const dir = join(folder, 'sub-01', ...(session ? ['ses-' + session] : []), 'anat');
            await mkdir(dir, { recursive: true });
            const prefix = 'sub-01' + (session ? '_ses-' + session : '');
            const images = families.flatMap((family) =>
              family.values.map((value) => ({
                name: `${prefix}_${family.entity}-${value}_${family.suffix}.nii.gz`,
                bytes: niftiFixture(),
              })),
            );
            const metadata = families.flatMap((family) => [
              {
                name: `${prefix}_${family.suffix}.json`,
                bytes: Buffer.from('{"Manufacturer":"Synthetic collection"}'),
              },
              {
                name: `${prefix}_${family.entity}-${family.values[0]}_${family.suffix}.json`,
                bytes: Buffer.from('{"RepetitionTime":2}'),
              },
            ]);
            // Run 02 is deliberately incomplete and remains separate from the runless collection.
            const separate = { name: `${prefix}_run-02_flip-02_VFA.nii.gz`, bytes: niftiFixture() };
            const files = [...images, ...metadata, separate];
            if (format === 'loose')
              for (const file of files) await writeFile(join(dir, file.name), file.bytes);
            const zip =
              format === 'mixed' ? images.filter((_, index) => index === 1 || index === 3) : files;
            const tar = format === 'mixed' ? images.filter((_, index) => index === 5) : files;
            const squash = format === 'mixed' ? images.filter((_, index) => index === 2) : files;
            if (format === 'mixed')
              for (const file of [
                ...metadata,
                ...images.filter((_, index) => index === 0 || index === 4),
                separate,
              ])
                await writeFile(join(dir, file.name), file.bytes);
            if (format === 'zip' || format === 'mixed')
              await writeFile(join(dir, 'scans.zip'), zipFixture(zip));
            if (format === 'tar' || format === 'mixed')
              await writeFile(
                join(dir, 'scans.tar.gz'),
                gzipSync(tarFixture(...tar.map((file) => tarRecord(file.name, file.bytes)))),
              );
            if (format === 'squashfs' || format === 'mixed')
              await writeFile(
                join(dir, 'scans.sqfs'),
                squashfsFiles(
                  [...squash]
                    .sort((a, b) => (a.name < b.name ? -1 : 1))
                    .map((file) => ({
                      name: file.name,
                      text: file.name.endsWith('.gz') ? 'fixture image' : file.bytes.toString(),
                    })),
                ),
              );
            for (const name of await readdir(dir))
              original.set(join(dir, name), await readFile(join(dir, name)));
          }
          root = await vscode.commands.executeCommand<DirectoryEntry>(
            'bidsExplorer.addDataset',
            vscode.Uri.file(folder),
          );
          assert.ok(root);
          const rootRows = await provider.getChildren(provider.element(root));
          const subject = rootRows.find(
            (row): row is EntryElement => row.type === 'entry' && row.entry.name === 'sub-01',
          )!;
          const branches = sessions ? await provider.getChildren(subject) : [subject];
          assert.equal(branches.length, sessions ? 2 : 1);
          for (const branch of branches) {
            const modalities = await provider.getChildren(branch);
            const modality = modalities.find(
              (row): row is EntryElement => row.type === 'entry' && row.entry.name === 'anat',
            )!;
            const rows = await provider.getChildren(modality);
            assert.equal(rows.length, 4, 'Three collections and a separate incomplete run');
            for (const family of families) {
              const collection = rows.find(
                (row): row is EntryElement =>
                  row.type === 'entry' && row.acquisition?.collection?.entity === family.entity,
              )!;
              assert.ok(collection);
              const item = provider.getTreeItem(collection);
              assert.equal(item.label, family.label);
              assert.equal(item.contextValue, 'acquisitionCollection');
              assert.equal(item.command, undefined);
              assert.equal(item.resourceUri, undefined);
              assert.equal(provider.getParent(collection), modality);
              assert.doesNotMatch(String(item.description), /index 02|TR|TE/);
              assert.ok(item.tooltip instanceof vscode.MarkdownString);
              assert.match(item.tooltip.value, new RegExp(family.suffix));
              const children = await provider.getChildren(collection);
              assert.deepEqual(
                children.map((row) => provider.getTreeItem(row).label),
                ['Shared JSON', ...family.variants],
              );
              assert.equal(provider.getParent(children[0]), collection);
              const variants = children.slice(1) as EntryElement[];
              for (let index = 0; index < variants.length; index++) {
                const variant = variants[index];
                assert.equal(provider.getParent(variant), collection);
                const resources = await provider.getChildren(variant);
                assert.deepEqual(
                  resources.map((row) => provider.getTreeItem(row).label),
                  index === 0
                    ? ['Image', 'Acquisition metadata', 'Original JSON']
                    : ['Image', 'Acquisition metadata'],
                );
                assert.equal(provider.getParent(resources[0]), variant);
                const metadata = await loadLogicalInheritance(
                  provider.browser.source,
                  variant.entry,
                  new AbortController().signal,
                );
                if (index === 0) {
                  // Same-level generic and specific JSON retain the existing conservative rule.
                  assert.equal(metadata.status, 'unresolved');
                  assert.match(metadata.issues.join(' '), /Ambiguous JSON metadata/);
                  assert.equal(metadata.sources.length, 2);
                  assert.deepEqual(metadata.fields, []);
                } else {
                  assert.equal(metadata.status, 'resolved');
                  assert.equal(
                    metadata.fields.find((field) => field.key === 'Manufacturer')?.value.valueText,
                    '"Synthetic collection"',
                  );
                  assert.equal(
                    metadata.fields.find((field) => field.key === 'RepetitionTime'),
                    undefined,
                  );
                }
              }
              const all: TreeElement[] = [
                collection,
                ...children,
                ...(await provider.getChildren(variants[0])),
              ];
              assert.equal(
                new Set(all.map((row) => provider.getTreeItem(row).id)).size,
                all.length,
                'Collection, variant and resource IDs remain distinct',
              );
              const panel = await vscode.commands.executeCommand<vscode.WebviewPanel>(
                'bidsExplorer.inspectMetadata',
                variants[0],
              );
              assert.ok(panel);
              panel.dispose();
            }
          }
          for (const [file, bytes] of original) assert.deepEqual(await readFile(file), bytes);
        } finally {
          await vscode.commands.executeCommand('workbench.action.closeAllEditors');
          if (root)
            await vscode.commands.executeCommand(
              'bidsExplorer.removeDataset',
              provider.element(root),
            );
          await rm(folder, { recursive: true, force: true });
        }
      });
});
