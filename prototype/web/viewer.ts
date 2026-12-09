import {
  FramePlayback,
  VoxelInspection,
  goToPosition,
  type InspectionState,
  type ViewerAdapter,
} from '../../src/webview/viewerState.js';
import {
  resolveSignalTiming,
  type SignalTiming,
  type VoxelSignal,
} from '../../src/webview/voxelSignal.js';
import { imageLimit } from './provider.js';

const mount = document.querySelector<HTMLElement>('#scan-canvas')!;
const controls = document.querySelector<HTMLElement>('#frame-controls')!;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const slider = document.querySelector<HTMLInputElement>('#frame')!;
const position = document.querySelector<HTMLOutputElement>('#frame-position')!;

async function decompress(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  if (new DataView(bytes).byteLength < 2 || new DataView(bytes).getUint16(0) !== 0x1f8b)
    return bytes;
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > imageLimit)
        throw new Error('This scan expands beyond the 64 MiB browser preview limit.');
      parts.push(next.value);
    }
  } finally {
    await reader.cancel();
  }
  return new Blob(parts).arrayBuffer();
}

const scalarBits = new Map([
  [2, 8],
  [4, 16],
  [8, 32],
  [16, 32],
  [64, 64],
  [256, 8],
  [512, 16],
  [768, 32],
]);

function checkNifti(bytes: ArrayBuffer) {
  const header = new DataView(bytes);
  const littleEndian = bytes.byteLength >= 352 && header.getInt32(0, true) === 348;
  if (
    bytes.byteLength < 352 ||
    header.getInt32(0, littleEndian) !== 348 ||
    header.getUint32(344) !== 0x6e2b3100
  )
    throw new Error('This prototype opens single-file NIfTI-1 scans.');

  const rank = header.getInt16(40, littleEndian);
  const bits = header.getInt16(72, littleEndian);
  const type = header.getInt16(70, littleEndian);
  if ((rank !== 3 && rank !== 4) || scalarBits.get(type) !== bits)
    throw new Error('Select a 3D or 4D NIfTI-1 scan with a supported scalar format.');

  let length = bits / 8;
  for (let axis = 0; axis < rank; axis++) {
    const dimension = header.getInt16(42 + axis * 2, littleEndian);
    if (dimension < 1) throw new Error('Invalid NIfTI-1 dimensions.');
    length *= dimension;
  }
  const offset = header.getFloat32(108, littleEndian);
  if (!Number.isInteger(offset) || offset < 352 || length > bytes.byteLength - offset)
    throw new Error('NIfTI-1 data is truncated or has an invalid offset.');
}

async function open(event: MessageEvent<unknown>) {
  if (
    event.source !== parent ||
    event.origin !== location.origin ||
    !event.ports[0] ||
    !event.data ||
    typeof event.data !== 'object'
  )
    return;
  const { backend, bytes, name } = event.data as {
    backend?: string;
    bytes?: unknown;
    name?: unknown;
  };
  if (
    (backend !== 'BrainBrowser' && backend !== 'NiiVue') ||
    !(bytes instanceof ArrayBuffer) ||
    typeof name !== 'string'
  )
    return;

  window.removeEventListener('message', onMessage);
  const port = event.ports[0];
  try {
    if (bytes.byteLength > imageLimit) throw new Error('File exceeds the preview size limit.');
    const data = await decompress(bytes);
    checkNifti(data);
    const viewer =
      backend === 'BrainBrowser'
        ? await (await import('./brainbrowser.js')).openBrainBrowser(data, mount)
        : await (await import('./niivue.js')).openNiiVue(data, name.replace(/\.gz$/i, ''), mount);
    bindControls(viewer, headerTiming(data, viewer.frames));
    port.postMessage({});
  } catch (error) {
    port.postMessage({ error: String(error) });
  } finally {
    port.close();
  }
}

function headerTiming(data: ArrayBuffer, total: number): SignalTiming {
  const header = new DataView(data);
  const little = header.getInt32(0, true) === 348;
  return resolveSignalTiming(
    total,
    {},
    {
      units: header.getUint8(123),
      step: header.getFloat32(92, little),
      offset: header.getFloat32(136, little),
    },
  );
}

function bindControls(viewer: ViewerAdapter, timing: SignalTiming) {
  const state = { frame: 1, loadedFrames: viewer.frames, playbackRate: 2, playing: false };
  const info: InspectionState = {};
  const panel = document.querySelector<HTMLElement>('#inspection')!;
  const form = document.querySelector<HTMLFormElement>('#position-form')!;
  const space = document.querySelector<HTMLSelectElement>('#space')!;
  const fields = [...form.querySelectorAll('input')];
  const error = document.querySelector<HTMLElement>('#position-error')!;
  const signalPanel = document.querySelector<HTMLElement>('#signal')!;
  const rate = document.querySelector<HTMLSelectElement>('#playback-rate')!;
  const physicalOption = space.options[1];
  panel.hidden = false;
  controls.hidden = viewer.frames < 2;
  slider.max = String(viewer.frames);
  const pathElement = document.querySelector('#signal-path')!;
  const cursor = document.querySelector('#signal-cursor')!;
  let renderedSignal: VoxelSignal | undefined;
  let signalX: ((value: number) => number) | undefined;

  function render() {
    slider.value = String(state.frame);
    position.value = `${state.frame} / ${viewer.frames}`;
    play.textContent = state.playing ? 'Pause' : 'Play';
    const coords = info.coordinates;
    if (!coords) return;
    physicalOption.disabled = !coords.physical;
    const readout = (selector: string, text: string) =>
      (document.querySelector<HTMLElement>(selector)!.textContent = text);
    readout('#voxel-position', `Voxel ${coords.voxel.join(', ')}`);
    readout(
      '#voxel-physical',
      coords.physical
        ? `Physical ${coords.physical.map((value) => Number(value.toPrecision(7))).join(', ')} ${coords.units}`
        : 'Physical coordinates unavailable',
    );
    document.querySelector<HTMLElement>('#voxel-physical')!.title = coords.transform;
    readout('#voxel-value', `Value ${info.voxelValue}`);
    if (!form.contains(document.activeElement)) fill();
    const signal = info.signal;
    signalPanel.hidden = !signal?.x.length;
    if (!signal?.x.length) return;
    if (signal !== renderedSignal) {
      renderedSignal = signal;
      readout('#signal-label', `Voxel signal · ${signal.axis} · ${signal.units}`);
      const values = signal.values.filter((v): v is number => v !== null);
      const min = Math.min(...values),
        max = Math.max(...values);
      const x = (value: number) =>
        5 + (440 * (value - signal.x[0])) / (signal.x.at(-1)! - signal.x[0] || 1);
      signalX = x;
      const scale = Math.max(1, Math.abs(min), Math.abs(max));
      const span = max / scale - min / scale;
      const y = (value: number) =>
        span === 0 ? 35 : 65 - (60 * (value / scale - min / scale)) / span;
      const path = signal.values
        .map((value, i) =>
          value === null
            ? ''
            : `${i === 0 || signal.values[i - 1] === null ? 'M' : 'L'}${x(signal.x[i])} ${y(value)}`,
        )
        .join(' ');
      pathElement.setAttribute('d', path);
    }
    const selected = String(signalX!(info.signalPosition!));
    cursor.setAttribute('x1', selected);
    cursor.setAttribute('x2', selected);
  }
  function fill() {
    const coords = info.coordinates;
    const values = space.value === 'physical' ? coords?.physical : coords?.voxel;
    fields.forEach((field, i) => {
      field.value = values ? String(Number(values[i].toPrecision(8))) : '';
    });
  }
  const inspection = new VoxelInspection(info, render);
  const update = () => {
    inspection.update(viewer, state.frame, viewer.frames, viewer.frames, timing);
    render();
  };
  const playback = new FramePlayback(
    state,
    {
      now: () => performance.now(),
      request: (callback) => requestAnimationFrame(callback),
      cancel: (id) => cancelAnimationFrame(id),
    },
    (index) => {
      viewer.selectFrame(index);
      update();
    },
    render,
  );
  const dispatch = (action: string, value?: unknown) => {
    playback.dispatch(action, value);
    render();
  };
  slider.oninput = () => dispatch('frame', slider.valueAsNumber);
  rate.onchange = () => dispatch('playbackRate', Number(rate.value));
  play.onclick = () => dispatch(state.playing ? 'pause' : 'play');
  space.onchange = fill;
  form.onsubmit = (event) => {
    event.preventDefault();
    const result = goToPosition(viewer, {
      space: space.value,
      coordinates: fields.map((field) => field.valueAsNumber),
    });
    error.textContent = result?.error ?? '';
    error.hidden = !error.textContent;
    update();
    if (!error.textContent) fill();
  };
  viewer.onPositionChange(update);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) dispatch('pause');
  });
  window.addEventListener(
    'pagehide',
    () => {
      playback.pause();
      inspection.cancel();
    },
    { once: true },
  );
  update();
}

function onMessage(event: MessageEvent<unknown>) {
  void open(event).catch((error: unknown) => {
    mount.textContent = String(error);
  });
}
window.addEventListener('message', onMessage);
