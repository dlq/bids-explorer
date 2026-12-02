import type { DatasetProvider, Member } from './provider.js';

/** Asymmetric known-value NIfTI-1 fixture, generated when first selected. */
function phantom(frames: number): ArrayBuffer {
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

export function syntheticProvider(linked = false): DatasetProvider {
  const id = linked ? 'synthetic-linked' : 'synthetic';
  const name = linked ? 'Linked pipeline' : 'Synthetic study';
  const entries = new Map<string, Member>();
  const files = new Map<string, { size: number; generate: () => ArrayBuffer }>();
  const entry = (path: string, kind: Member['kind']) => {
    const parent = path.split('/').slice(0, -1).join('/');
    if (parent && !entries.has(parent)) entry(parent, 'directory');
    entries.set(path, { id: path, path, kind, source: name, revision: '1' });
  };
  const text = (path: string, content: string) => {
    const bytes = new TextEncoder().encode(content).buffer;
    entry(path, 'file');
    files.set(path, { size: bytes.byteLength, generate: () => bytes.slice(0) });
  };
  const json = (path: string, content: object) => text(path, JSON.stringify(content));
  const image = (path: string, frames: number) => {
    entry(path, 'file');
    files.set(path, { size: 352 + 2 * 32 * 40 * 24 * frames, generate: () => phantom(frames) });
  };

  if (linked) {
    json('dataset_description.json', { Name: name, DatasetType: 'derivative' });
    json('T1w.json', { Manufacturer: 'Linked scanner' });
    image('sub-01/ses-01/anat/sub-01_ses-01_desc-linked_T1w.nii', 1);
    image('sub-01/ses-03/anat/sub-01_ses-03_desc-linked_T1w.nii', 1);
  } else {
    json('dataset_description.json', { Name: 'Synthetic study', BIDSVersion: '1.11.2' });
    json('T1w.json', { Manufacturer: 'Synthetic scanner', MagneticFieldStrength: 3 });
    json('task-rest_bold.json', { TaskName: 'rest', RepetitionTime: 2, EchoTime: 0.028 });
    image('sub-01/ses-01/anat/sub-01_ses-01_T1w.nii', 1);
    image('sub-01/ses-01/func/sub-01_ses-01_task-rest_bold.nii', 8);
    json('sub-01/ses-01/func/sub-01_ses-01_task-rest_bold.json', { EchoTime: 0.031 });
    image('sub-02/ses-01/anat/sub-02_ses-01_T1w.nii', 1);
    text(
      'participants.tsv',
      'participant_id\tlabel\nsub-01\tPilot participant\nsub-02\tControl participant\n',
    );
    text('sub-01/sub-01_sessions.tsv', 'session_id\tlabel\nses-01\tBaseline visit\n');
    json('derivatives/example/dataset_description.json', {
      Name: 'Example pipeline',
      DatasetType: 'derivative',
    });
    image('derivatives/example/sub-01/ses-01/anat/sub-01_ses-01_desc-preproc_T1w.nii', 1);
    image('derivatives/example/sub-01/ses-02/anat/sub-01_ses-02_desc-preproc_T1w.nii', 1);
    image('derivatives/example/sub-01/anat/sub-01_desc-preproc_T1w.nii', 1);
  }

  return {
    id,
    name,
    async list(path, signal) {
      signal.throwIfAborted();
      if (path && entries.get(path)?.kind !== 'directory') throw new Error('Unknown directory.');
      const members = [...entries.values()].filter(
        (member) => member.path.split('/').slice(0, -1).join('/') === path,
      );
      return { coverage: 'complete', members };
    },
    async read(member, maxBytes, signal) {
      signal.throwIfAborted();
      const original = entries.get(member.id);
      const file = files.get(member.id);
      if (!file || original?.revision !== member.revision || original.path !== member.path)
        throw new Error('File or revision unavailable.');
      if (file.size > maxBytes) throw new Error('File exceeds the preview size limit.');
      return file.generate();
    },
  };
}
