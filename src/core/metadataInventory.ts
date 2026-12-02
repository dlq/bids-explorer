import type { DirectoryEntry } from './directory.js';
import { inheritanceBoundary, type MetadataLevel } from './inheritance.js';

interface MetadataInventoryAccess {
  root(datasetUri: string): Promise<DirectoryEntry>;
  list(
    directory: DirectoryEntry,
    signal: AbortSignal,
  ): Promise<{
    entries: readonly DirectoryEntry[];
    error?: string;
  }>;
  resource(entry: DirectoryEntry): DirectoryEntry;
  track(entry: DirectoryEntry): Promise<void>;
}

/** Capture root-to-parent metadata candidates with their logical scope and physical identity. */
export async function collectMetadataInventory(
  access: MetadataInventoryAccess,
  selection: DirectoryEntry,
  signal: AbortSignal,
): Promise<{ target: DirectoryEntry; levels: readonly MetadataLevel[] }> {
  signal.throwIfAborted();
  const parts = selection.relativePath.split('/').slice(0, -1);
  if (parts.length >= 128) throw new Error('Metadata inspection exceeds 128 ancestor levels.');
  const boundary = inheritanceBoundary(selection);
  let directory: DirectoryEntry | undefined = await access.root(selection.datasetUri);
  let path = '';
  let incomplete: string | undefined;
  const levels: MetadataLevel[] = [];
  const target = access.resource(selection);
  for (const part of [...parts, undefined]) {
    signal.throwIfAborted();
    let entries: readonly DirectoryEntry[] = [];
    if (directory) {
      try {
        for (const physical of directory.logical?.sources ?? [directory])
          await access.track(physical);
        const branch = await access.list(directory, signal);
        entries = branch.entries;
        incomplete ??= branch.error;
      } catch (error) {
        signal.throwIfAborted();
        incomplete ??= String(error);
      }
    }
    if (part !== undefined) {
      const next: readonly DirectoryEntry[] = entries.filter((entry) => entry.name === part);
      directory = next.find((entry) => entry.kind === 'directory');
      if (!directory || next.length > 1)
        incomplete ??= 'A logical ancestor is missing or has conflicting source types.';
    } else {
      const current = entries.find(
        (entry) =>
          entry.kind === 'file' &&
          entry.name === target.name &&
          access.resource(entry).uri === target.uri,
      );
      if (!current)
        incomplete ??= 'The selected physical source changed or is unavailable. Refresh the tree.';
      else await access.track(current);
    }
    if (path === boundary || path.startsWith(boundary ? boundary + '/' : '')) {
      const physicalEntries = entries.flatMap((entry) => entry.metadataVersions ?? [entry]);
      const markers = physicalEntries.filter(
        (entry) => entry.name === 'dataset_description.json' && entry.kind === 'file',
      );
      if (markers.length) levels.length = 0;
      if (markers.length > 1)
        incomplete ??= 'Multiple dataset descriptions at the same logical level.';
      if (
        entries.some(
          (entry) =>
            entry.paging && (entry.paging.next || entry.paging.page > 1 || entry.paging.failures),
        )
      )
        incomplete ??= 'Paged metadata coverage is incomplete.';
      const candidates = physicalEntries.filter((entry) =>
        /\.(json|bval|bvec|tsv)$/.test(entry.name),
      );
      levels.push({
        relativePath: path,
        coverage: incomplete ? 'incomplete' : 'complete',
        error: incomplete,
        entries: candidates.map((entry) => access.resource(entry)),
      });
    }
    if (part !== undefined) path = path ? path + '/' + part : part;
  }
  return { target, levels };
}
