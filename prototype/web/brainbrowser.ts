import type { ViewerAdapter } from '../../src/webview/viewerState.js';

const axes = ['xspace', 'yspace', 'zspace'] as const;
type Axis = (typeof axes)[number];
type Point = [number, number, number];

interface BrainVolume {
  current_time: number;
  header: Record<Axis, { space_length: number }> & {
    time?: { space_length: number };
    order: Axis[];
  };
  getVoxelCoords(): { i: number; j: number; k: number };
  setVoxelCoords(i: number, j: number, k: number): void;
  voxelToWorld(i: number, j: number, k: number): { x: number; y: number; z: number };
  getIntensityValue(i: number, j: number, k: number, frame: number): number;
}
interface BrainViewer {
  volumes: BrainVolume[];
  addEventListener(name: 'cursorupdate' | 'sliceupdate', callback: () => void): void;
  render(): void;
  redrawVolumes(): void;
  setDefaultPanelSize(width: number, height: number): void;
  setPanelSize(width: number, height: number, options: { scale_image: boolean }): void;
  loadDefaultColorMapFromFile(input: HTMLInputElement, cursor: string, callback: () => void): void;
  loadVolume(description: { type: 'nifti1'; nii_source: ArrayBuffer }, callback: () => void): void;
}
declare global {
  interface Window {
    BrainBrowser?: {
      VolumeViewer: { start(element: string, callback: (viewer: BrainViewer) => void): void };
    };
  }
}

export async function openBrainBrowser(
  bytes: ArrayBuffer,
  mount: HTMLElement,
): Promise<ViewerAdapter> {
  const script = document.createElement('script');
  script.src = new URL('../vendor/brainbrowser.js', import.meta.url).href;
  await new Promise<void>((resolve, reject) => {
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('BrainBrowser assets are missing. See the prototype setup guide.'));
    document.head.append(script);
  });
  const brain = window.BrainBrowser;
  if (!brain) throw new Error('BrainBrowser did not initialize.');

  const viewer = await new Promise<BrainViewer>((resolve) =>
    brain.VolumeViewer.start(mount.id, resolve),
  );
  const panelWidth = () => Math.max(1, Math.min(300, Math.floor(mount.clientWidth / 3) - 4));
  let width = panelWidth();
  viewer.setDefaultPanelSize(width, 220);
  const input = document.createElement('input');
  input.type = 'file';
  const colors = new DataTransfer();
  const grayscale = Array.from({ length: 256 }, (_, i) => {
    const value = i / 255;
    return `${value} ${value} ${value} 1`;
  }).join('\n');
  colors.items.add(new File([grayscale], 'grayscale.txt'));
  input.files = colors.files;
  await new Promise<void>((resolve) =>
    viewer.loadDefaultColorMapFromFile(input, '#ffce59', resolve),
  );
  await new Promise<void>((resolve) =>
    viewer.loadVolume({ type: 'nifti1', nii_source: bytes }, resolve),
  );
  viewer.render();
  let resizeTask: number | undefined;
  const scheduleResize = () => {
    window.clearTimeout(resizeTask);
    resizeTask = window.setTimeout(() => {
      const next = panelWidth();
      if (next !== width) {
        width = next;
        viewer.setPanelSize(width, 220, { scale_image: true });
      }
    });
  };
  new ResizeObserver(scheduleResize).observe(mount);
  window.addEventListener('resize', scheduleResize);
  const volume = viewer.volumes[0];
  // BrainBrowser APIs take indices in header.order. Expose x/y/z in the UI.
  const ordered = (point: readonly number[]) =>
    volume.header.order.map((axis) => point[axes.indexOf(axis)]) as Point;
  const voxel = () => {
    const { i, j, k } = volume.getVoxelCoords();
    const indices = [i, j, k];
    return axes.map((axis) => indices[volume.header.order.indexOf(axis)]);
  };
  const world = (point: readonly number[]) => {
    const { x, y, z } = volume.voxelToWorld(...ordered(point));
    return [x, y, z] as Point;
  };
  const origin = world([0, 0, 0]);
  const basis = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((axis) => world(axis).map((value, i) => value - origin[i]));
  const cofactors = [
    cross(basis[1], basis[2]),
    cross(basis[2], basis[0]),
    cross(basis[0], basis[1]),
  ];
  const determinant = dot(basis[0], cofactors[0]);
  const header = new DataView(bytes);
  const little = header.getInt32(0, true) === 348;
  const units = new Map([
    [1, 'm'],
    [2, 'mm'],
    [3, 'µm'],
  ]).get(header.getUint8(123) & 7);
  const hasAffine = header.getInt16(252, little) > 0 || header.getInt16(254, little) > 0;
  const physicalAvailable =
    !!units &&
    hasAffine &&
    Number.isFinite(determinant) &&
    determinant !== 0 &&
    origin.every(Number.isFinite);
  return {
    frames: volume.header.time?.space_length ?? 1,
    dimensions: () => axes.map((axis) => volume.header[axis].space_length),
    coordinates() {
      const indices = voxel();
      return {
        voxel: indices,
        physical: physicalAvailable ? world(indices) : undefined,
        units,
        transform: physicalAvailable
          ? 'Image coordinates use the viewer’s NIfTI affine.'
          : 'Physical coordinates unavailable. The NIfTI affine or spatial units are missing or invalid.',
      };
    },
    physicalToVoxel(coordinates) {
      const delta = coordinates.map((value, i) => value - origin[i]);
      return cofactors.map((axis) => Math.round(dot(axis, delta) / determinant));
    },
    moveToVoxel(indices) {
      volume.setVoxelCoords(...ordered(indices));
      viewer.redrawVolumes();
    },
    valueAt: (indices, frame) => volume.getIntensityValue(...ordered(indices), frame),
    onPositionChange(changed) {
      viewer.addEventListener('cursorupdate', changed);
      viewer.addEventListener('sliceupdate', changed);
    },
    selectFrame(frame: number) {
      volume.current_time = frame;
      viewer.redrawVolumes();
    },
  };
}

function cross(a: readonly number[], b: readonly number[]): Point {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a: readonly number[], b: readonly number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
