import { observeSourcePickers } from './sourcePickerObserver';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as vscode from 'vscode';
import { extensionId } from '../extensionId';
import { niftiFixture } from '../niftiFixture';
import { zipFixture } from '../zipFixture';
import type { DirectoryEntry } from '../../core/directory';
import type { DatasetTreeProvider } from '../../ui/datasetTreeProvider';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
suite('Native field-map navigation', () => {
  test('recorded links wait for an explicit source choice and use the existing image viewer', async function () {
    this.timeout(30000);
    const { provider } = await vscode.extensions
      .getExtension<{ provider: DatasetTreeProvider }>(extensionId)!
      .activate();
    const folder = await mkdtemp(join(tmpdir(), 'bids-fieldmap-ui-'));
    let root: DirectoryEntry | undefined;
    const picker = observeSourcePickers();
    try {
      await mkdir(join(folder, 'sub-01', 'fmap'), { recursive: true });
      await mkdir(join(folder, 'sub-01', 'func'), { recursive: true });
      await writeFile(join(folder, 'dataset_description.json'), '{}');
      const image = 'sub-01/func/sub-01_task-rest_bold.nii.gz';
      await writeFile(join(folder, image), niftiFixture());
      await writeFile(
        join(folder, 'sub-01.zip'),
        zipFixture([{ name: image, bytes: niftiFixture() }]),
      );
      await writeFile(join(folder, 'sub-01/fmap/sub-01_phasediff.nii.gz'), niftiFixture());
      await writeFile(
        join(folder, 'sub-01/fmap/sub-01_phasediff.json'),
        JSON.stringify({ IntendedFor: 'func/sub-01_task-rest_bold.nii.gz' }),
      );
      root = await vscode.commands.executeCommand<DirectoryEntry>(
        'bidsExplorer.addDataset',
        vscode.Uri.file(folder),
      );
      assert.ok(root);
      let current = root;
      for (const name of ['sub-01', 'fmap', 'sub-01_phasediff.nii.gz'])
        current = (await provider.browser.children(current)).find((row) => row.name === name)!;
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      const pending = vscode.commands.executeCommand(
        'bidsExplorer.showFieldmapLinks',
        provider.element(current),
      );
      await picker.waitFor('Recorded field-map links');
      assert.equal(vscode.window.tabGroups.all.flatMap((group) => group.tabs).length, 0);
      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await picker.waitFor('Open linked scan');
      assert.equal(vscode.window.tabGroups.all.flatMap((group) => group.tabs).length, 0);
      await vscode.commands.executeCommand('workbench.action.quickOpenSelectNext');
      await picker.waitFor('Open linked scan', true);
      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await pending;
      const deadline = Date.now() + 5000;
      while (!vscode.window.tabGroups.all.some((group) => group.tabs.length)) {
        assert.ok(Date.now() < deadline, 'The chosen image should open');
        await delay(25);
      }
      const tabs = vscode.window.tabGroups.all.flatMap((group) => group.tabs);
      assert.equal(tabs.length, 1);
      const input = tabs[0].input;
      assert.ok(input instanceof vscode.TabInputWebview);
      assert.ok(input.viewType.includes('bidsExplorer.progressiveNifti'));
      assert.equal(tabs[0].label, 'sub-01_task-rest_bold.nii.gz');
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      const stale = vscode.commands.executeCommand(
        'bidsExplorer.showFieldmapLinks',
        provider.element(current),
      );
      await picker.waitFor('Recorded field-map links');
      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await picker.waitFor('Open linked scan');
      await writeFile(
        join(folder, 'sub-01/fmap/sub-01_phasediff.json'),
        '{"IntendedFor":"func/changed_bold.nii.gz"}',
      );
      await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
      await stale;
      await delay(100);
      assert.equal(
        vscode.window.tabGroups.all.flatMap((group) => group.tabs).length,
        0,
        'Metadata changed while choosing: no stale target opens',
      );
      await writeFile(
        join(folder, 'sub-01/fmap/sub-01_phasediff.json'),
        JSON.stringify({ IntendedFor: 'func/sub-01_task-rest_bold.nii.gz' }),
      );
      const cancelled = vscode.commands.executeCommand(
        'bidsExplorer.showFieldmapLinks',
        provider.element(current),
      );
      await picker.waitFor('Recorded field-map links');
      await vscode.commands.executeCommand('bidsExplorer.cancel');
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          cancelled,
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Cancelled picker remained open')), 5000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
      assert.equal(vscode.window.tabGroups.all.flatMap((group) => group.tabs).length, 0);
    } finally {
      picker.dispose();
      await vscode.commands.executeCommand('workbench.action.closeQuickOpen');
      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
      if (root)
        await vscode.commands.executeCommand('bidsExplorer.removeDataset', provider.element(root));
      await rm(folder, { recursive: true, force: true });
    }
  });
});
