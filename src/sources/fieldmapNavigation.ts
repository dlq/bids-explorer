import { entryKey, type DirectoryEntry, type SourceRevision } from '../core/directory';
import { resolveFieldmapRelationships, type FieldmapScan } from '../core/fieldmapRelationships';
import { layoutHint } from '../core/logicalLayout';
import { yieldTask } from '../core/yieldTask';
import { captureLogicalInheritance, type LogicalMetadataSource } from './logicalInheritance';

/** Explicit, bounded host work. Never recursively index the dataset to follow a recorded link. */
export async function collectFieldmapNavigation(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  signal: AbortSignal,
) {
  const revisions = new Map<string, { entry: DirectoryEntry; revision: SourceRevision }>();
  const guards: (() => Promise<void>)[] = [];
  let listings = 0;
  const track = async (entry: DirectoryEntry) => {
    const key = entry.archive?.sourceUri ?? entry.uri;
    if (!revisions.has(key)) revisions.set(key, { entry, revision: await source.revision(entry) });
  };
  const access: LogicalMetadataSource = {
    root: (uri) => source.root(uri),
    revision: (entry) => source.revision(entry),
    async children(directory, abort, beforeArchive) {
      abort.throwIfAborted();
      if (++listings > 2048) throw new Error('Field-map search reached its 2,048-listing limit.');
      return source.children(directory, abort, beforeArchive);
    },
  };
  async function list(directory: DirectoryEntry) {
    signal.throwIfAborted();
    for (const physical of directory.logical?.sources ?? [directory]) await track(physical);
    const entries = await access.children(directory, signal, track);
    const partial = entries.some(
      (entry) =>
        !!(entry.paging && (entry.paging.next || entry.paging.page > 1 || entry.paging.failures)) ||
        (entry.logical?.sources ?? [entry]).some(
          (physical) =>
            physical.archive?.unreadable ||
            (physical.archive?.memberPath === '' && !layoutHint(physical)),
        ),
    );
    await yieldTask();
    signal.throwIfAborted();
    return { entries, partial };
  }
  const snapshot = async (entry: DirectoryEntry): Promise<FieldmapScan> => {
    await track(entry);
    const captured = await captureLogicalInheritance(access, entry, signal);
    guards.push(captured.verify);
    return { entry, root: captured.root, metadata: captured.result };
  };
  const selected = await snapshot(selection);
  const initial = await resolveFieldmapRelationships(
    selected,
    { scans: [], coverage: 'unknown' },
    signal,
  );
  const root = await source.root(selection.datasetUri);

  // Exact path traversal also works for IntendedFor targets in another participant.
  async function locate(path: string) {
    let directory = root;
    let partial = false;
    const parts = path.split('/');
    for (let index = 0; index < parts.length; index++) {
      const branch = await list(directory);
      partial ||= branch.partial;
      if (
        directory.relativePath !== selected.root &&
        directory.relativePath.startsWith(selected.root ? selected.root + '/' : '') &&
        branch.entries.some((entry) => entry.name === 'dataset_description.json')
      )
        return { entries: [], partial: true };
      const matches = branch.entries.filter(
        (entry) => entry.name === parts[index] && !entry.paging,
      );
      if (index === parts.length - 1) return { entries: matches, partial };
      if (matches.length !== 1 || matches[0].kind !== 'directory')
        return { entries: [], partial: true };
      directory = matches[0];
    }
    return { entries: [], partial: true };
  }
  const links = [];
  const issues = [...initial.issues];
  for (const link of initial.links.filter((link) => link.field === 'IntendedFor')) {
    if (!link.path) {
      links.push(link);
      continue;
    }
    try {
      const found = await locate(link.path);
      const scans: FieldmapScan[] = [];
      for (const entry of found.entries) {
        await track(entry);
        scans.push({ entry, root: selected.root });
      }
      const resolved = await resolveFieldmapRelationships(
        selected,
        { scans, scope: link.path, coverage: found.partial ? 'partial' : 'complete' },
        signal,
      );
      links.push(
        resolved.links.find(
          (item) => item.field === link.field && item.reference === link.reference,
        )!,
      );
    } catch (error) {
      signal.throwIfAborted();
      issues.push(String(error));
      links.push({ ...link, status: 'unreadable' as const });
    }
  }
  if (initial.links.some((link) => link.field !== 'IntendedFor')) {
    const participant = selection.relativePath
      .slice(selected.root ? selected.root.length + 1 : 0)
      .split('/')[0];
    const scope = [selected.root, participant].filter(Boolean).join('/');
    const scans: FieldmapScan[] = [];
    let partial = false;
    try {
      const found = await locate(scope);
      partial = found.partial;
      const queue = found.entries.filter((entry) => entry.kind === 'directory');
      if (queue.length !== 1 || !/^sub-[a-zA-Z0-9+]+$/.test(participant)) partial = true;
      const seen = new Set<string>();
      while (queue.length && scans.length < 512) {
        const directory = queue.shift()!;
        const key = entryKey(directory);
        if (seen.has(key)) {
          partial = true;
          continue;
        }
        seen.add(key);
        const branch = await list(directory);
        partial ||= branch.partial;
        // Nested datasets do not share participant-scoped B0 identifiers.
        if (branch.entries.some((entry) => entry.name === 'dataset_description.json')) continue;
        for (let index = 0; index < branch.entries.length; index++) {
          if (index % 256 === 0) {
            await yieldTask();
            signal.throwIfAborted();
          }
          const entry = branch.entries[index];
          if (entry.kind === 'directory' && !entry.paging && !entry.name.startsWith('.')) {
            if (queue.length < 2048) queue.push(entry);
            else partial = true;
          }
          if (entry.kind === 'symlink') partial = true;
          if (entry.kind !== 'file' || !/\.nii(?:\.gz)?$/.test(entry.name)) continue;
          if (scans.length === 512) {
            partial = true;
            break;
          }
          scans.push(await snapshot(entry));
        }
      }
      partial ||= queue.length > 0;
    } catch (error) {
      signal.throwIfAborted();
      partial = true;
      issues.push(String(error));
    }
    const resolved = await resolveFieldmapRelationships(
      selected,
      { scans, scope, coverage: partial ? 'partial' : 'complete' },
      signal,
    );
    links.push(...resolved.links.filter((link) => link.field !== 'IntendedFor'));
  }
  const verify = async () => {
    for (const guard of guards) await guard();
    for (const { entry, revision } of revisions.values()) {
      signal.throwIfAborted();
      const current = await source.revision(entry);
      if (current.size !== revision.size || current.modifiedAt !== revision.modifiedAt)
        throw new Error(
          'A field-map source changed. Refresh the BIDS tree and check the links again.',
        );
    }
    signal.throwIfAborted();
  };
  await verify();
  return { selection, links, issues, verify };
}
