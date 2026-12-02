import type { Niivue, NVImage } from '@niivue/niivue';
import type { NavigationAdapter } from './viewerState.js';

const spatialUnits = new Map([
  [1, 'm'],
  [2, 'mm'],
  [3, 'µm'],
]);

export function niivueNavigation(viewer: Niivue, image: NVImage): NavigationAdapter {
  return {
    dimensions: () => image.dimsRAS?.slice(1, 4) ?? [],
    coordinates() {
      const voxel = Array.from(viewer.frac2vox(viewer.scene.crosshairPos));
      const header = image.hdr;
      const units = spatialUnits.get((header?.xyzt_units ?? 0) & 7);
      const matrix = image.matRAS;
      const [a, b, c, , d, e, f, , g, h, i] = matrix ?? [];
      const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
      const valid =
        matrix &&
        Array.from(matrix).every(Number.isFinite) &&
        Number.isFinite(determinant) &&
        determinant !== 0;
      const hasQform = (header?.qform_code ?? 0) > 0;
      const hasSform = (header?.sform_code ?? 0) > 0;
      const physical =
        units && valid && (hasQform || hasSform)
          ? Array.from(viewer.vox2mm(voxel, matrix))
          : undefined;
      const transform = !units
        ? 'Physical coordinates unavailable. Spatial units are missing.'
        : !hasQform && !hasSform
          ? 'Physical coordinates unavailable. No qform or sform is recorded.'
          : !physical?.every(Number.isFinite)
            ? 'Physical coordinates unavailable. The viewer transform is invalid.'
            : hasQform && hasSform
              ? 'Image coordinates use the viewer’s NIfTI affine. Both qform and sform are recorded and may differ.'
              : 'Image coordinates use the viewer’s NIfTI affine.';
      return {
        voxel,
        physical: physical?.every(Number.isFinite) ? physical : undefined,
        units,
        transform,
      };
    },
    physicalToVoxel: (mm) => Array.from(image.mm2vox(mm)),
    moveToVoxel(voxel) {
      const current = viewer.frac2vox(viewer.scene.crosshairPos);
      viewer.moveCrosshairInVox(
        voxel[0] - current[0],
        voxel[1] - current[1],
        voxel[2] - current[2],
      );
    },
    valueAt: (voxel, frame) => image.getValue(voxel[0], voxel[1], voxel[2], frame),
  };
}
