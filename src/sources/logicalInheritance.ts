import { entryArchiveUri } from '../core/archiveUri';
import { type DirectoryEntry, type SourceRevision } from '../core/directory';
import { resolveInheritance } from '../core/inheritance';
import { collectMetadataInventory } from '../core/metadataInventory';
import { layoutHint } from '../core/logicalLayout';
import { parseJsonMetadata } from '../core/metadata';
import type { LogicalDirectorySource } from './logicalDirectory';
import { readTextSnapshot } from './textSnapshotReader';

export type LogicalMetadataSource = Pick<LogicalDirectorySource, 'root' | 'children' | 'revision'>;

function resource(entry: DirectoryEntry): DirectoryEntry {
  return entry.archive && entry.kind === 'file' ? { ...entry, uri: entryArchiveUri(entry) } : entry;
}

/** Inspect the same logical ancestors that the browser exposes, retaining physical choices. */
export async function loadLogicalInventory(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  signal: AbortSignal,
) {
  const revisions = new Map<string, { entry: DirectoryEntry; revision: SourceRevision }>();
  const track = async (entry: DirectoryEntry): Promise<void> => {
    signal.throwIfAborted();
    const key = entry.archive?.sourceUri ?? entry.uri;
    if (!revisions.has(key)) revisions.set(key, { entry, revision: await source.revision(entry) });
  };
  const inventory = await collectMetadataInventory(
    {
      root: (uri) => source.root(uri),
      async list(directory, abort) {
        const entries = await source.children(directory, abort, track);
        // Unnamed roots still present after projection were deferred by the browse budget.
        const deferred = entries.some((entry) =>
          entry.logical?.sources.some(
            (physical) => physical.archive?.memberPath === '' && !layoutHint(physical),
          ),
        );
        return {
          entries,
          error: deferred
            ? 'Some archive sources were deferred or could not be indexed.'
            : undefined,
        };
      },
      resource,
      track,
    },
    selection,
    signal,
  );
  return {
    ...inventory,
    track,
    verify: async () => {
      for (const { entry, revision } of revisions.values()) {
        signal.throwIfAborted();
        const current = await source.revision(entry);
        if (current.size !== revision.size || current.modifiedAt !== revision.modifiedAt)
          throw new Error('Source changed during metadata inspection. Run Inspect again.');
      }
      signal.throwIfAborted();
    },
  };
}

/** Selected-file JSON inspection reuses the bounded logical ancestor inventory. */
export async function loadLogicalInheritance(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  signal: AbortSignal,
) {
  return (await captureLogicalInheritance(source, selection, signal)).result;
}

/** Keep the revision guard alive while a native navigation choice is on screen. */
export async function captureLogicalInheritance(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  signal: AbortSignal,
) {
  const inventory = await loadLogicalInventory(source, selection, signal);
  const result = await resolveInheritance(
    inventory.target,
    inventory.levels,
    async (entry, abort) => {
      await inventory.track(entry);
      return parseJsonMetadata(await readTextSnapshot(entry.uri, abort), abort);
    },
    signal,
  );
  await inventory.verify();
  return { result, root: inventory.levels[0].relativePath, verify: inventory.verify };
}
