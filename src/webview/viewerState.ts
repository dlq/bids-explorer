import { readVoxelSignal, signalTime, type SignalTiming, type VoxelSignal } from './voxelSignal.js';

export interface ViewerCoordinates {
  voxel: readonly number[];
  physical?: readonly number[];
  units?: string;
  transform: string;
}

export interface NavigationAdapter {
  dimensions(): readonly number[];
  coordinates(): ViewerCoordinates;
  physicalToVoxel(coordinates: number[]): readonly number[];
  moveToVoxel(voxel: readonly number[]): void;
  valueAt(voxel: readonly number[], frame: number): number;
}

export interface ViewerAdapter extends NavigationAdapter {
  readonly frames: number;
  selectFrame(frame: number): void;
  onPositionChange(changed: () => void): void;
}

interface FrameState {
  frame: number;
  loadedFrames: number;
  playing?: boolean;
  playbackRate: number;
}

interface PlaybackClock {
  now(): number;
  request(callback: (now: number) => void): number;
  cancel(id: number): void;
}

/** Display and commands are one-based. Renderer frame indices are zero-based. */
export class FramePlayback {
  private timer?: number;
  private deadline = 0;

  constructor(
    readonly state: FrameState,
    private readonly clock: PlaybackClock,
    private readonly select: (index: number) => void,
    private readonly changed: () => void,
  ) {}

  dispatch(action: string, value?: unknown): boolean {
    if (action === 'pause') {
      this.pause();
    } else if (action === 'play') {
      if (this.state.playing || this.state.loadedFrames < 2) return true;
      if (this.state.frame === this.state.loadedFrames) this.selectFrame(1);
      this.state.playing = true;
      this.startTimer();
    } else if (action === 'playbackRate') {
      if (typeof value === 'number' && [1, 2, 5, 10].includes(value)) {
        this.state.playbackRate = value;
        if (this.state.playing) this.startTimer();
      }
    } else if (action === 'frame') {
      if (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= this.state.loadedFrames
      ) {
        this.pause();
        this.selectFrame(value);
      }
    } else {
      return false;
    }
    return true;
  }

  pause(): void {
    if (this.timer !== undefined) this.clock.cancel(this.timer);
    this.timer = undefined;
    this.state.playing = false;
  }

  private selectFrame(frame: number) {
    this.state.frame = frame;
    this.select(frame - 1);
  }

  private startTimer() {
    if (this.timer !== undefined) this.clock.cancel(this.timer);
    this.deadline = this.clock.now() + 1000 / this.state.playbackRate;
    this.schedule();
  }

  private schedule() {
    this.timer = this.clock.request((now) => {
      this.timer = undefined;
      if (now >= this.deadline) {
        this.deadline = now + 1000 / this.state.playbackRate;
        this.selectFrame(this.state.frame + 1);
        if (this.state.frame >= this.state.loadedFrames) this.pause();
        this.changed();
      }
      if (this.state.playing) this.schedule();
    });
  }
}

export function goToPosition(
  adapter: NavigationAdapter,
  value: unknown,
): { error?: string } | undefined {
  if (!value || typeof value !== 'object' || !('space' in value) || !('coordinates' in value))
    return;
  const { space, coordinates } = value;
  if (
    (space !== 'voxel' && space !== 'physical') ||
    !Array.isArray(coordinates) ||
    coordinates.length !== 3 ||
    !coordinates.every((part: unknown) => typeof part === 'number' && Number.isFinite(part))
  )
    return;
  if (space === 'physical' && !adapter.coordinates().physical)
    return { error: 'Physical coordinates are unavailable for this image.' };
  if (space === 'voxel' && !coordinates.every(Number.isInteger))
    return { error: 'Enter whole-number voxel indices.' };

  const voxel =
    space === 'physical'
      ? adapter.physicalToVoxel(coordinates as number[])
      : (coordinates as number[]);
  const dimensions = adapter.dimensions();
  if (
    voxel.length !== 3 ||
    !voxel.every((index, axis) => Number.isInteger(index) && index >= 0 && index < dimensions[axis])
  )
    return { error: 'That position is outside the image.' };
  adapter.moveToVoxel(voxel);
  return {};
}

export function voxelValue(value: number): string {
  return Number.isFinite(value) ? String(Number(value.toPrecision(8))) : String(value);
}

export interface InspectionState {
  coordinates?: ViewerCoordinates;
  voxelValue?: string;
  signal?: VoxelSignal;
  signalPosition?: number;
}

/** Keeps a bounded trace tied to the current voxel, available frames and timing. */
export class VoxelInspection {
  private key = '';
  private generation = 0;

  constructor(
    private readonly state: InspectionState,
    private readonly changed: () => void,
  ) {}

  cancel(): void {
    this.generation++;
    this.key = '';
  }

  update(
    adapter: NavigationAdapter,
    frame: number,
    total: number,
    available: number,
    timing: SignalTiming,
  ): void {
    const coordinates = adapter.coordinates();
    this.state.coordinates = coordinates;
    const { voxel } = coordinates;
    this.state.voxelValue = voxelValue(adapter.valueAt(voxel, frame - 1));
    if (total < 2) {
      this.cancel();
      this.state.signal = undefined;
      this.state.signalPosition = undefined;
      return;
    }
    this.state.signalPosition = timing.source ? signalTime(frame - 1, timing) : frame;
    const key = [voxel.join(','), total, available].join(':');
    if (key === this.key) return;
    this.key = key;
    const generation = ++this.generation;
    this.state.signal = {
      voxel,
      total,
      frames: [],
      x: [],
      values: [],
      axis: '',
      units: '',
      pending: true,
    };
    void readVoxelSignal(
      voxel,
      total,
      available,
      (index) => adapter.valueAt(voxel, index),
      timing,
      () => this.generation !== generation,
    ).then((signal) => {
      if (!signal || this.generation !== generation) return;
      this.state.signal = signal;
      this.changed();
    });
  }
}
