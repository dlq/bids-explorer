import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FramePlayback,
  VoxelInspection,
  goToPosition,
  type InspectionState,
  type NavigationAdapter,
} from '../../webview/viewerState';

void test('playback waits for frames, uses renderer indices, and restarts and pauses at boundaries', () => {
  let now = 0;
  let callback: ((time: number) => void) | undefined;
  const selection: number[] = [];
  const state = { frame: 1, loadedFrames: 0, playing: false, playbackRate: 5 };
  const playback = new FramePlayback(
    state,
    {
      now: () => now,
      request: (fn) => {
        callback = fn;
        return 1;
      },
      cancel: () => {
        callback = undefined;
      },
    },
    (index) => selection.push(index),
    () => {},
  );
  const tick = (time: number) => {
    now = time;
    callback?.(now);
  };
  playback.dispatch('play');
  assert.equal(state.playing, false);
  state.loadedFrames = 3;
  playback.dispatch('frame', 3);
  playback.dispatch('playbackRate', 2);
  playback.dispatch('play');
  assert.deepEqual(selection, [2, 0]);
  tick(499);
  assert.equal(state.frame, 1);
  tick(500);
  assert.equal(state.frame, 2);
  tick(1000);
  assert.equal(state.playing, false);
  assert.deepEqual(selection, [2, 0, 1, 2]);
  playback.dispatch('play');
  playback.dispatch('frame', 2);
  playback.dispatch('frame', 9);
  assert.equal(state.playing, false);
  assert.equal(state.frame, 2);
  assert.equal(callback, undefined);
  assert.equal(playback.dispatch('unsupported'), false);
  playback.dispatch('pause');
  assert.equal(state.playing, false);
  playback.dispatch('play');
  playback.dispatch('play');
  playback.dispatch('playbackRate', 10);
  assert.equal(state.playbackRate, 10);
  playback.dispatch('playbackRate', 99);
  assert.equal(state.playbackRate, 10);
  playback.dispatch('playbackRate', '2');
  assert.equal(state.playbackRate, 10);
  playback.dispatch('frame', 1.5);
  assert.equal(state.frame, 2);
  playback.pause();
});

void test('position commands validate coordinates before moving either renderer', () => {
  let moved: readonly number[] = [];
  const adapter: NavigationAdapter = {
    dimensions: () => [10, 20, 30],
    coordinates: () => ({ voxel: [0, 0, 0], physical: [0, 0, 0], transform: '' }),
    physicalToVoxel: (point) => point.map((n) => n / 2),
    moveToVoxel: (point) => {
      moved = point;
    },
    valueAt: () => 0,
  };
  assert.deepEqual(goToPosition(adapter, { space: 'physical', coordinates: [2, 4, 6] }), {});
  assert.deepEqual(moved, [1, 2, 3]);
  assert.match(
    goToPosition(adapter, { space: 'voxel', coordinates: [10, 0, 0] })!.error!,
    /outside/,
  );
  assert.match(
    goToPosition(adapter, { space: 'voxel', coordinates: [1.5, 0, 0] })!.error!,
    /whole-number/,
  );
  assert.equal(goToPosition(adapter, { space: 'voxel', coordinates: [0, null, 0] }), undefined);
});

void test('inspection replaces stale voxel samples and moves the frame cursor without resampling', async () => {
  let voxel = [0, 0, 0];
  let reads = 0;
  const adapter: NavigationAdapter = {
    dimensions: () => [10, 10, 10],
    coordinates: () => ({ voxel, transform: '' }),
    physicalToVoxel: () => [],
    moveToVoxel: () => {},
    valueAt: ([x], frame) => {
      reads++;
      return x + frame * 4;
    },
  };
  const state: InspectionState = {};
  let notify!: () => void;
  const sampled = new Promise<void>((resolve) => {
    notify = resolve;
  });
  const inspection = new VoxelInspection(state, notify);
  inspection.update(adapter, 1, 8, 1, {});
  voxel = [5, 0, 0];
  inspection.update(adapter, 1, 8, 8, { step: 2, source: 'NIfTI header' });
  await sampled;
  assert.deepEqual(state.signal?.values, [5, 9, 13, 17, 21, 25, 29, 33]);
  assert.equal(state.signal?.pending, false);
  const before = reads;
  inspection.update(adapter, 3, 8, 8, { step: 2, source: 'NIfTI header' });
  assert.equal(state.signalPosition, 4);
  assert.equal(state.voxelValue, '13');
  assert.equal(reads, before + 1);
  inspection.update(adapter, 1, 1, 1, {});
  assert.equal(state.signal, undefined);
});
