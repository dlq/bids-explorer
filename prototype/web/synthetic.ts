import { viewerFixture } from '../../src/test/viewerFixture.js';
import type { DatasetProvider, Member } from './provider.js';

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
    files.set(path, {
      size: 352 + 2 * 32 * 40 * 24 * frames,
      generate: () => viewerFixture(frames),
    });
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
      return Promise.resolve({ coverage: 'complete' as const, members });
    },
    async read(member, maxBytes, signal) {
      signal.throwIfAborted();
      const original = entries.get(member.id);
      const file = files.get(member.id);
      if (!file || original?.revision !== member.revision || original.path !== member.path)
        throw new Error('File or revision unavailable.');
      if (file.size > maxBytes) throw new Error('File exceeds the preview size limit.');
      return Promise.resolve(file.generate());
    },
  };
}
