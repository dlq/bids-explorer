import { assertArchivePath } from './archive.js';
import type { DirectoryEntry } from './directory.js';
import { interpretEntry } from './entities.js';
import type { InheritedField, InheritanceResult, MetadataSource } from './inheritance.js';
import type { Coverage } from './resources.js';
import { physicalResourceKey } from './resources.js';
import { yieldTask } from './yieldTask.js';

type LinkField = 'IntendedFor' | 'B0FieldIdentifier' | 'B0FieldSource';
export interface FieldmapScan {
  readonly entry: DirectoryEntry;
  /** Nearest declared dataset root, relative to the registered logical tree. */
  readonly root: string;
  readonly metadata?: InheritanceResult;
  readonly error?: string;
}
export interface FieldmapInventory {
  readonly scans: readonly FieldmapScan[];
  /** Coverage of scan identities AND their applicable metadata within the supplied scope. */
  readonly coverage: Coverage;
  /** Complete coverage applies only below this logical directory; defaults to selected.root. */
  readonly scope?: string;
}
export interface FieldmapEvidence {
  readonly field: InheritedField;
  /** Original snapshots preserve JSON pointers, revisions and inheritance history. */
  readonly sources: readonly MetadataSource[];
}
export interface FieldmapLink {
  readonly field: LinkField;
  readonly reference: string;
  readonly path?: string;
  readonly status:
    'resolved' | 'ambiguous' | 'missing' | 'unchecked' | 'unreadable' | 'invalid' | 'unsupported';
  readonly recorded: FieldmapEvidence;
  readonly candidates: readonly {
    readonly entry: DirectoryEntry;
    readonly evidence?: FieldmapEvidence;
  }[];
}
export interface FieldmapRelationships {
  readonly selection: DirectoryEntry;
  readonly links: readonly FieldmapLink[];
  readonly issues: readonly string[];
}

function subject(scan: FieldmapScan): string | undefined {
  const value = interpretEntry(scan.entry).entities.find((item) => item.key === 'sub');
  return value?.status === 'resolved' ? value.value : undefined;
}
function identity(entry: DirectoryEntry): string {
  return physicalResourceKey(entry.archive ?? { sourceUri: entry.uri });
}
function usable(scan: FieldmapScan): boolean {
  const metadata = scan.metadata;
  return (
    !!metadata &&
    !scan.error &&
    metadata.status === 'resolved' &&
    metadata.coverage === 'complete' &&
    metadata.target.datasetUri === scan.entry.datasetUri &&
    metadata.target.relativePath === scan.entry.relativePath &&
    identity(metadata.target) === identity(scan.entry)
  );
}
function field(scan: FieldmapScan, key: LinkField) {
  if (!usable(scan)) return undefined;
  const metadata = scan.metadata!;
  const found = metadata.fields.find((item) => item.key === key);
  if (!found) return undefined;
  const sources = metadata.sources.filter((source) =>
    found.history.some((item) => item.sourceUri === source.entry.uri),
  );
  return { field: found, sources } satisfies FieldmapEvidence;
}
function values(evidence: FieldmapEvidence): readonly string[] | undefined {
  if (evidence.field.value.duplicated || evidence.field.value.valueText.length > 65536) return;
  try {
    const value: unknown = JSON.parse(evidence.field.value.valueText);
    const list: unknown[] = Array.isArray(value) ? value : [value];
    if (
      list.length > 256 ||
      list.some(
        (item) =>
          typeof item !== 'string' ||
          !item.length ||
          item.length > 4096 ||
          /[\u0000-\u001f\u007f]/.test(item),
      )
    )
      return;
    return [...new Set(list as string[])];
  } catch {
    return;
  }
}
function targetPath(
  scan: FieldmapScan,
  reference: string,
): { path: string } | { status: 'invalid' | 'unsupported' } {
  let relative: string;
  if (reference.startsWith('bids:')) {
    if (!reference.startsWith('bids::')) return { status: 'unsupported' }; // DatasetLinks needs an authorized provider.
    relative = reference.slice(6);
  } else {
    const participant = subject(scan);
    if (!participant) return { status: 'unsupported' };
    relative = `sub-${participant}/${reference}`;
  }
  try {
    assertArchivePath(relative);
    if (/[%?#]/.test(relative)) return { status: 'invalid' };
  } catch {
    return { status: 'invalid' };
  }
  return { path: scan.root ? scan.root + '/' + relative : relative };
}

/** Resolve supplied snapshots only. An optional selector limits work, preserving original evidence. */
export async function resolveFieldmapRelationships(
  selected: FieldmapScan,
  inventory: FieldmapInventory,
  signal: AbortSignal,
  only?: Pick<FieldmapLink, 'field' | 'reference'>,
): Promise<FieldmapRelationships> {
  signal.throwIfAborted();
  assertArchivePath(selected.root, true);
  const scope = inventory.scope ?? selected.root;
  assertArchivePath(scope, true);
  if (selected.root && scope !== selected.root && !scope.startsWith(selected.root + '/'))
    throw new Error('Inventory coverage crosses the declared dataset root.');
  const covers = (path: string) => !scope || path === scope || path.startsWith(scope + '/');
  if (inventory.scans.length > 10000)
    throw new Error('Field-map inventory exceeds 10,000 scan records.');
  const links: FieldmapLink[] = [];
  const issues: string[] = [];
  const result = () => ({ selection: selected.entry, links, issues });
  if (!usable(selected)) {
    issues.push(selected.error ?? 'Selected acquisition metadata is unchecked or unresolved.');
    return result();
  }
  const sameScope = (scan: FieldmapScan) =>
    scan.entry.datasetUri === selected.entry.datasetUri &&
    scan.root === selected.root &&
    scan.entry.relativePath.startsWith(selected.root ? selected.root + '/' : '');
  if (!sameScope(selected))
    throw new Error('Selected acquisition is outside its declared dataset root.');
  // Parse each snapshot field at most once even when an acquisition names many B0 groups.
  const cache = new Map<FieldmapScan, Map<LinkField, ReturnType<typeof read>>>();
  function read(scan: FieldmapScan, key: LinkField) {
    const evidence = field(scan, key);
    return evidence ? { evidence, references: values(evidence) } : undefined;
  }
  function recordedField(scan: FieldmapScan, key: LinkField) {
    let fields = cache.get(scan);
    if (!fields) {
      fields = new Map();
      cache.set(scan, fields);
    }
    if (!fields.has(key)) fields.set(key, read(scan, key));
    return fields.get(key);
  }
  const participants = new Map<FieldmapScan, string | undefined>();
  function participant(scan: FieldmapScan) {
    if (!participants.has(scan)) participants.set(scan, subject(scan));
    return participants.get(scan);
  }
  for (const key of ['IntendedFor', 'B0FieldIdentifier', 'B0FieldSource'] as const) {
    if (only && key !== only.field) continue;
    const parsed = recordedField(selected, key);
    const recorded = parsed?.evidence;
    if (!recorded) continue;
    const references = parsed.references;
    if (!references) {
      links.push({
        field: key,
        reference: recorded.field.value.valueText,
        status: 'invalid',
        recorded,
        candidates: [],
      });
      continue;
    }
    for (const reference of references) {
      if (only && reference !== only.reference) continue;
      await yieldTask();
      signal.throwIfAborted();
      const target = key === 'IntendedFor' ? targetPath(selected, reference) : undefined;
      if (target && 'status' in target) {
        links.push({ field: key, reference, status: target.status, recorded, candidates: [] });
        continue;
      }
      if (!target && !participant(selected)) {
        links.push({ field: key, reference, status: 'unsupported', recorded, candidates: [] });
        continue;
      }
      const candidates = new Map<string, FieldmapLink['candidates'][number]>();
      const participantRoot = [selected.root, `sub-${participant(selected)}`]
        .filter(Boolean)
        .join('/');
      let unchecked = inventory.coverage !== 'complete' || !covers(target?.path ?? participantRoot);
      let unreadable = inventory.coverage === 'failed';
      for (let i = 0; i < inventory.scans.length; i++) {
        if (i % 64 === 0) {
          await yieldTask();
          signal.throwIfAborted();
        }
        const scan = inventory.scans[i];
        if (!sameScope(scan)) continue;
        if (
          target
            ? scan.entry.relativePath !== target.path
            : participant(scan) !== participant(selected)
        )
          continue;
        if (scan.error || scan.entry.kind !== 'file' || scan.entry.archive?.unreadable) {
          unreadable = true;
          continue;
        }
        let evidence: FieldmapEvidence | undefined;
        if (!target) {
          if (!usable(scan)) {
            unchecked = true;
            continue;
          }
          const matched = recordedField(
            scan,
            key === 'B0FieldIdentifier' ? 'B0FieldSource' : 'B0FieldIdentifier',
          );
          if (!matched) continue;
          evidence = matched.evidence;
          const declared = matched.references;
          if (!declared) {
            unreadable = true;
            continue;
          }
          if (!declared.includes(reference)) continue;
        }
        if (!/\.nii(?:\.gz)?$/.test(scan.entry.name)) continue;
        candidates.set(JSON.stringify([scan.entry.relativePath, identity(scan.entry)]), {
          entry: scan.entry,
          evidence,
        });
      }
      const found = [...candidates.values()];
      const ambiguous = new Set(found.map((item) => item.entry.relativePath)).size !== found.length;
      links.push({
        field: key,
        reference,
        path: target?.path,
        recorded,
        candidates: found,
        status: unreadable
          ? 'unreadable'
          : unchecked
            ? 'unchecked'
            : ambiguous
              ? 'ambiguous'
              : found.length
                ? 'resolved'
                : 'missing',
      });
    }
  }
  signal.throwIfAborted();
  return result();
}
