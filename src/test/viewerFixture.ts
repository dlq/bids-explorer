/** Asymmetric known-value NIfTI-1 fixture, generated when first selected. */
export function viewerFixture(frames: number): ArrayBuffer {
  const dimensions = [32, 40, 24];
  const [sx, sy, sz] = dimensions;
  const bytes = new ArrayBuffer(352 + 2 * sx * sy * sz * frames);
  const header = new DataView(bytes);
  header.setInt32(0, 348, true);
  const dims = [frames > 1 ? 4 : 3, ...dimensions, frames, 1, 1, 1];
  dims.forEach((dim, i) => header.setInt16(40 + i * 2, dim, true));
  header.setInt16(70, 4, true);
  header.setInt16(72, 16, true);
  [1, 2, 2.5, 3, 2, 1, 1, 1].forEach((pixdim, i) => header.setFloat32(76 + i * 4, pixdim, true));
  header.setFloat32(108, 352, true);
  header.setFloat32(112, 1, true);
  header.setUint8(123, 10);
  header.setInt16(254, 1, true);
  [2, 2.5, 3].forEach((spacing, i) => {
    header.setFloat32(280 + i * 20, spacing, true);
    header.setFloat32(292 + i * 16, [-32, -50, -36][i], true);
  });
  new Uint8Array(bytes, 344, 4).set([110, 43, 49, 0]);

  let offset = 352;
  for (let t = 0; t < frames; t++) {
    for (let z = 0; z < sz; z++) {
      for (let y = 0; y < sy; y++) {
        for (let x = 0; x < sx; x++) {
          const inside = ((x - 16) / 14) ** 2 + ((y - 20) / 17) ** 2 + ((z - 12) / 10) ** 2 < 1;
          header.setInt16(offset, inside ? 20 + x + 2 * y + 3 * z + 4 * t : 0, true);
          offset += 2;
        }
      }
    }
  }
  return bytes;
}
