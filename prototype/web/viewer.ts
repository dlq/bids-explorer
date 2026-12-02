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

async function open(event: MessageEvent) {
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

  window.removeEventListener('message', open);
  const port = event.ports[0];
  try {
    if (bytes.byteLength > imageLimit) throw new Error('File exceeds the preview size limit.');
    const data = await decompress(bytes);
    checkNifti(data);
    const viewer =
      backend === 'BrainBrowser'
        ? await (await import('./brainbrowser.js')).openBrainBrowser(data, mount)
        : await (await import('./niivue.js')).openNiiVue(data, name.replace(/\.gz$/i, ''), mount);
    if (viewer.frames > 1) {
      controls.hidden = false;
      slider.max = String(viewer.frames);
      position.value = `1 / ${viewer.frames}`;
      const select = (frame: number) => {
        viewer.selectFrame(frame - 1);
        slider.value = String(frame);
        position.value = `${frame} / ${viewer.frames}`;
      };
      let timer: number | undefined;
      const stop = () => {
        window.clearInterval(timer);
        timer = undefined;
        play.textContent = 'Play';
      };
      slider.oninput = () => {
        stop();
        select(slider.valueAsNumber);
      };
      play.onclick = () => {
        if (timer !== undefined) {
          stop();
          return;
        }
        if (slider.valueAsNumber === viewer.frames) select(1);
        play.textContent = 'Pause';
        timer = window.setInterval(() => {
          const next = slider.valueAsNumber + 1;
          select(next);
          if (next === viewer.frames) stop();
        }, 500);
      };
    }
    port.postMessage({});
  } catch (error) {
    port.postMessage({ error: String(error) });
  } finally {
    port.close();
  }
}

window.addEventListener('message', open);
