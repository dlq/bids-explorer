import type { DatasetProvider, Member } from './provider.js';

export async function folderProvider(
  files: Iterable<File>,
  signal: AbortSignal,
): Promise<DatasetProvider> {
  const branches = new Map<string, Member[]>([['', []]]);
  const originals = new Map<string, File>();
  let root: string | undefined;

  function insert(member: Member) {
    const parent = member.path.split('/').slice(0, -1).join('/');
    if (!branches.has(parent)) {
      branches.set(parent, []);
      insert({
        id: parent,
        path: parent,
        kind: 'directory',
        source: member.source,
        revision: 'directory',
      });
    }
    branches.get(parent)!.push(member);
  }

  let count = 0;
  for (const file of files) {
    if (++count % 256 === 0) await new Promise<void>((done) => setTimeout(done));
    signal.throwIfAborted();
    const [folder, ...parts] = file.webkitRelativePath.split('/');
    root ??= folder;
    if (
      !folder ||
      folder !== root ||
      !parts.length ||
      parts.length > 128 ||
      parts.some((part) => !part || part === '.' || part === '..' || part.includes('\\'))
    )
      throw new Error('Select one BIDS dataset folder.');
    const path = parts.join('/');
    if (originals.has(path)) throw new Error('The selected folder contains duplicate paths.');
    originals.set(path, file);
    insert({ id: path, path, kind: 'file', source: root, revision: revision(file) });
  }
  if (!root || !originals.has('dataset_description.json'))
    throw new Error('Choose a folder containing dataset_description.json at its root.');
  return {
    id: `local:${root}`,
    name: root,
    async list(path, signal) {
      signal.throwIfAborted();
      const members = branches.get(path);
      if (!members) throw new Error('Unknown directory.');
      return Promise.resolve({ members, coverage: 'complete' as const });
    },
    async read(member, maxBytes, signal) {
      signal.throwIfAborted();
      const file = originals.get(member.id);
      if (!file || member.path !== member.id || member.revision !== revision(file))
        throw new Error('The selected file or revision is unavailable.');
      if (file.size > maxBytes) throw new Error('File exceeds the preview size limit.');
      const bytes = await file.arrayBuffer();
      signal.throwIfAborted();
      return bytes;
    },
  };
}

function revision(file: File) {
  return `${file.size}:${file.lastModified}`;
}
