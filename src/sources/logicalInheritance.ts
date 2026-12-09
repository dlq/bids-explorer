import { entryArchiveUri } from '../core/archiveUri';
import type { DirectoryEntry } from '../core/directory';
import { resolveInheritance } from '../core/inheritance';
import { collectMetadataInventory } from '../core/metadataInventory';
import { layoutHint } from '../core/logicalLayout';
import { parseJsonMetadata } from '../core/metadata';
import type { LogicalDirectorySource } from './logicalDirectory';
import { readTextSnapshot } from './textSnapshotReader';
import { SourceRevisions } from './sourceRevisions';

export type LogicalMetadataSource = Pick<LogicalDirectorySource, 'root' | 'children' | 'revision'>;

function resource(entry: DirectoryEntry): DirectoryEntry {
  return entry.archive && entry.kind === 'file' ? { ...entry, uri: entryArchiveUri(entry) } : entry;
}

/** Inspect the same logical ancestors that the browser exposes, retaining physical choices. */
export async function loadLogicalInventory(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  signal: AbortSignal,
  revisions = new SourceRevisions(source, signal),
) {
  const track = (entry: DirectoryEntry) => revisions.track(entry);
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
    verify: () => revisions.verify(),
  };
}

/** Selected-file JSON inspection reuses the bounded logical ancestor inventory. */
export async function loadLogicalInheritance(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  signal: AbortSignal,
) {
  const captured = await captureLogicalInheritance(source, selection, signal);
  await captured.verify();
  return captured.result;
}

/** Capture metadata without publishing it; callers must verify before use and after choices. */
export async function captureLogicalInheritance(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  signal: AbortSignal,
  revisions?: SourceRevisions,
) {
  const inventory = await loadLogicalInventory(source, selection, signal, revisions);
  const result = await resolveInheritance(
    inventory.target,
    inventory.levels,
    async (entry, abort) => {
      await inventory.track(entry);
      return parseJsonMetadata(await readTextSnapshot(entry.uri, abort), abort);
    },
    signal,
  );
  return { result, root: inventory.levels[0].relativePath, verify: inventory.verify };
}
