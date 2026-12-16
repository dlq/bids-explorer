export interface SignalTiming {
  step?: number;
  offset?: number;
  starts?: readonly number[];
  source?: string;
  units?: string;
}

export interface VoxelSignal {
  voxel: readonly number[];
  total: number;
  frames: number[];
  x: number[];
  values: (number | null)[];
  axis: string;
  units: string;
  pending: boolean;
}

/** Frame indices are zero based internally and one based on the plot. */
export function signalTime(frame: number, timing: SignalTiming): number {
  return timing.starts?.[frame] ?? (timing.offset ?? 0) + frame * (timing.step ?? 1);
}

export async function readVoxelSignal(
  voxel: readonly number[],
  total: number,
  available: number,
  read: (frame: number) => number,
  timing: SignalTiming,
  cancelled: () => boolean,
): Promise<VoxelSignal | undefined> {
  const count = Math.min(available, 4096);
  const signal: VoxelSignal = {
    voxel,
    total,
    frames: [],
    x: [],
    values: [],
    axis: timing.source ? 'Time (s) · ' + timing.source : 'Volume',
    units: timing.units ?? 'Image value (units not recorded)',
    pending: available < total,
  };
  for (let i = 0; i < count; i++) {
    if (i % 256 === 0) {
      // Coalesce same-turn moves without waiting for a webview timer on a single batch.
      if (count <= 256) await Promise.resolve();
      else await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return;
    }
    const frame = count === 1 ? 0 : Math.round((i * (available - 1)) / (count - 1));
    const value = read(frame);
    signal.frames.push(frame + 1);
    signal.x.push(timing.source ? signalTime(frame, timing) : frame + 1);
    signal.values.push(Number.isFinite(value) ? value : null);
  }
  return signal;
}

/** Resolve recorded metadata first. Use header timing only for explicit temporal units. */
export function resolveSignalTiming(
  total: number,
  recorded: SignalTiming,
  header: { units: number; step: number; offset: number },
): SignalTiming {
  if (recorded.starts?.length === total) return { ...recorded, source: 'JSON frame times' };
  if (recorded.step && Number.isFinite(recorded.step * (total - 1)))
    return { ...recorded, starts: undefined, source: 'JSON RepetitionTime' };
  const scale =
    new Map([
      [8, 1],
      [16, 0.001],
      [24, 0.000001],
    ]).get(header.units & 56) ?? 0;
  const step = header.step * scale;
  return {
    units: recorded.units,
    ...(step > 0 && Number.isFinite(step * (total - 1) + header.offset * scale)
      ? { step, offset: header.offset * scale, source: 'NIfTI header' }
      : {}),
  };
}
