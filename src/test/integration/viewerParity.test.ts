import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { DatasetBrowser } from '../../core/browser';
import { LocalDirectorySource } from '../../sources/localDirectory';
import { DatasetTreeProvider } from '../../ui/datasetTreeProvider';
import type { ImageState } from '../../webview/imageViewTypes';
import { extensionId } from '../extensionId';
import { viewerFixture } from '../viewerFixture';
import { observeProbedImage } from './assertHostMessages';

suite('Shared viewer fixture', () => {
  test('extension matches web coordinates, voxel values, trace and frame commands', async function () {
    this.timeout(60000);
    await vscode.extensions.getExtension(extensionId)!.activate();
    const folder = await mkdtemp(join(tmpdir(), 'bids-shared-viewer-'));
    const provider = new DatasetTreeProvider(new DatasetBrowser(new LocalDirectorySource()));
    try {
      await writeFile(join(folder, 'sub-01_task-rest_bold.nii'), new Uint8Array(viewerFixture(8)));
      const root = provider.browser.register(
        await provider.browser.source.root(vscode.Uri.file(folder).toString()),
      );
      const [entry] = await provider.getChildren(provider.element(root));
      const panel = await vscode.commands.executeCommand<vscode.WebviewPanel>(
        'bidsExplorer.openFile',
        entry,
      );
      assert.ok(panel);
      let state: Partial<ImageState> = {};
      let onState: (() => void) | undefined;
      const listener = observeProbedImage(panel.webview, (message: Partial<ImageState>) => {
        state = { ...state, ...message, signal: message.signal ?? state.signal };
        onState?.();
      });
      async function waitFor(expected: () => boolean, label: string, timeout = 7000) {
        if (expected()) return;
        // State changes are pushed by the viewer. Avoid queuing repeated layout inspections.
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            onState = undefined;
            reject(new Error(label + ': ' + JSON.stringify(state)));
          }, timeout);
          onState = () => {
            if (!expected()) return;
            clearTimeout(timer);
            onState = undefined;
            resolve();
          };
        });
      }
      const command = async (action: string, value?: unknown) => {
        assert.ok(
          await panel.webview.postMessage({ type: 'imageControl', control: { action, value } }),
          'Viewer did not accept ' + action,
        );
      };
      try {
        await listener.verify();
        // Allow the same cold WebGL startup budget as the progressive viewer test.
        await waitFor(
          () =>
            (state.loadedFrames === 8 &&
              state.navigationEnabled === true &&
              state.status === '8 frames loaded.') ||
            !!state.status?.startsWith('Unable'),
          'full dataset',
          20000,
        );
        assert.equal(state.loadedFrames, 8, state.status);
        await command('position', { space: 'voxel', coordinates: [9, 17, 8] });
        await waitFor(
          () =>
            state.voxelValue === '87' &&
            state.signal?.voxel.join() === '9,17,8' &&
            state.signal.values.length === 8,
          'first voxel',
        );
        assert.deepEqual(state.coordinates?.physical, [-14, -7.5, -12]);
        assert.deepEqual(state.signal?.values, [87, 91, 95, 99, 103, 107, 111, 115]);
        assert.deepEqual(state.signal?.x, [0, 2, 4, 6, 8, 10, 12, 14]);
        await command('frame', 8);
        await waitFor(() => state.voxelValue === '115', 'last volume');
        assert.equal(state.signalPosition, 14);
        await command('position', { space: 'physical', coordinates: [-12, -5, -9] });
        await waitFor(() => state.voxelValue === '121', 'physical position');
        assert.deepEqual(state.coordinates?.voxel, [10, 18, 9]);
        await command('playbackRate', 2);
        await command('play');
        await waitFor(
          () => state.playing === true && state.display?.frame === 2,
          'playback restart',
        );
        await command('pause');
        await waitFor(() => state.playing === false, 'paused');
      } finally {
        listener.dispose();
        panel.dispose();
      }
    } finally {
      provider.dispose();
      await rm(folder, { recursive: true, force: true });
    }
  });
});
