import { yieldTask } from './yieldTask.js';
import { entryKey, orderEntries, type DirectoryEntry } from './directory.js';
import { interpretEntry } from './entities.js';
import {
  displayEntryLabel,
  displayFileDetails,
  displayFileType,
  type TreeDescription,
} from './treeDescriptions.js';
import type { InheritanceResult } from './inheritance';

export interface Acquisition {
  readonly image: DirectoryEntry;
  readonly members: readonly DirectoryEntry[];
  readonly echoes?: readonly Acquisition[];
  readonly collection?: {
    readonly entity: 'flip' | 'inv' | 'mt';
    readonly variants: readonly Acquisition[];
  };
}

/** Shared presentation and variants, retaining the existing echo model for consumers. */
export function acquisitionCollection(acquisition: Acquisition) {
  const collection =
    acquisition.collection ??
    (acquisition.echoes ? { entity: 'echo' as const, variants: acquisition.echoes } : undefined);
  if (!collection) return undefined;
  const label = { echo: 'Echo', flip: 'Flip angle index', inv: 'Inversion index', mt: 'MT' }[
    collection.entity
  ];
  const unit = { echo: 'echoes', flip: 'flip indices', inv: 'inversion indices', mt: 'MT states' }[
    collection.entity
  ];
  return {
    ...collection,
    description: `${collection.variants.length} ${unit}`,
    variantLabel: (variant: Acquisition) => {
      const value = interpretEntry(variant.image).entities.find(
        (item) => item.key === collection.entity,
      )!.value!;
      return `${label} ${value}`;
    },
  };
}
interface Candidate {
  entry: DirectoryEntry;
  entities: string;
  signature: string;
  extension: string;
  suffix: string;
}
function candidate(entry: DirectoryEntry): Candidate | undefined {
  if (entry.kind !== 'file' || entry.logical?.conflict || entry.archive?.conflict) return undefined;
  const model = interpretEntry(entry);
  if (
    !model.filename?.suffix ||
    model.filename.unparsedTokens.length ||
    model.entities.some((entity) => entity.status !== 'resolved')
  )
    return undefined;
  const entities = JSON.stringify([
    entry.datasetUri,
    entry.relativePath.split('/').slice(0, -1).join('/'),
    model.entities
      .map((entity) => [entity.key, entity.value])
      .sort(([a], [b]) => a!.localeCompare(b!)),
  ]);
  return {
    entry,
    entities,
    signature: JSON.stringify([entities, model.filename.suffix]),
    extension: model.filename.extension ?? '',
    suffix: model.filename.suffix,
  };
}

/** Sibling-only, exact-entity associations. Shared/inherited metadata stays at its original scope. */
export async function groupAcquisitions(
  entries: readonly DirectoryEntry[],
  signal: AbortSignal,
): Promise<readonly (DirectoryEntry | Acquisition)[]> {
  const candidates: Candidate[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (i % 256 === 0) {
      await yieldTask();
      signal.throwIfAborted();
    }
    const parsed = candidate(entries[i]);
    if (parsed) candidates.push(parsed);
  }
  const signatures = new Map<string, Candidate[]>();
  const entities = new Map<string, Candidate[]>();
  for (const item of candidates)
    if (['.nii', '.nii.gz'].includes(item.extension)) {
      for (const [map, key] of [
        [signatures, item.signature],
        [entities, item.entities],
      ] as const) {
        const rows = map.get(key) ?? [];
        rows.push(item);
        map.set(key, rows);
      }
    }
  const grouped = new Map<string, DirectoryEntry[]>();
  for (const images of signatures.values())
    if (images.length === 1) grouped.set(entryKey(images[0].entry), []);
  const attached = new Set<string>();
  for (const item of candidates) {
    let matches: readonly Candidate[] = [];
    if (
      item.extension === '.json' ||
      (item.suffix === 'dwi' && ['.bval', '.bvec'].includes(item.extension))
    )
      matches = signatures.get(item.signature) ?? [];
    if (item.suffix === 'events' && ['.tsv', '.json'].includes(item.extension))
      matches = (entities.get(item.entities) ?? []).filter((image) => image.suffix === 'bold');
    if (matches.length !== 1) continue;
    const members = grouped.get(entryKey(matches[0].entry));
    if (members) {
      members.push(item.entry);
      attached.add(entryKey(item.entry));
    }
  }
  return entries.flatMap((entry) => {
    if (attached.has(entryKey(entry))) return [];
    const members = grouped.get(entryKey(entry));
    return [members ? { image: entry, members } : entry] as (DirectoryEntry | Acquisition)[];
  });
}

/** Project a complete BIDS branch into the same ordered rows for desktop and web. */
export async function projectAcquisitionRows(
  children: readonly DirectoryEntry[],
  complete: boolean,
  signal: AbortSignal,
): Promise<readonly (DirectoryEntry | Acquisition)[]> {
  const projected = complete
    ? await groupEchoCollections(
        await groupVariantCollections(await groupAcquisitions(children, signal), signal),
        signal,
      )
    : children;
  const entry = (row: DirectoryEntry | Acquisition) => ('image' in row ? row.image : row);
  // Sorting anchors carry presentation kinds, but must not merge physical sources by path.
  const originals = new Map<DirectoryEntry, DirectoryEntry | Acquisition>();
  const anchors = projected.map((row): DirectoryEntry =>
    'image' in row
      ? { ...row.image, kind: 'directory' }
      : row.metadataVersions
        ? { ...row, kind: 'file' }
        : row,
  );
  anchors.forEach((anchor, index) => originals.set(anchor, projected[index]));
  const original = (anchor: DirectoryEntry) => entry(originals.get(anchor)!);
  const ordered = await orderEntries(anchors, signal, true, (a, b) =>
    compareLogicalEntries(original(a), original(b)),
  );
  return ordered.map((anchor) => originals.get(anchor)!);
}

export function acquisitionResourceLabel(entry: DirectoryEntry): string {
  if (entry.name.endsWith('_events.json')) return 'Event definitions';
  if (entry.name.endsWith('.json')) return 'Original JSON';
  if (entry.name.endsWith('.bval')) return 'B-values';
  if (entry.name.endsWith('.bvec')) return 'B-vectors';
  return 'Events';
}

const collator = new Intl.Collator('en', { numeric: true });

/** Compare content and entity values, preserving the spelling of all displayed identifiers. */
export function compareLogicalEntries(a: DirectoryEntry, b: DirectoryEntry): number {
  return (
    collator.compare(displayEntryLabel(a), displayEntryLabel(b)) ||
    collator.compare(displayFileDetails(a), displayFileDetails(b)) ||
    collator.compare(displayFileType(a) ?? '', displayFileType(b) ?? '') ||
    collator.compare(a.name, b.name) ||
    entryKey(a).localeCompare(entryKey(b))
  );
}

/** Only effective, unambiguous recorded values; no duration or image geometry inference. */
export function acquisitionSummary(result: InheritanceResult): TreeDescription | undefined {
  if (result.status !== 'resolved' || result.coverage !== 'complete') return undefined;
  const text: string[] = [];
  const evidence: TreeDescription['evidence'][number][] = [];
  for (const [key, label, multiplier, unit] of [
    ['RepetitionTime', 'TR', 1, 's'],
    ['EchoTime', 'TE', 1000, 'ms'],
    ['AcquisitionDuration', 'duration', 1, 's'],
  ] as const) {
    const field = result.fields.find((field) => field.key === key)?.value;
    if (!field || field.type !== 'number' || field.duplicated) continue;
    const value = Number(field.valueText);
    if (!Number.isFinite(value) || value <= 0) continue;
    const source = result.sources.find((source) => source.entry.uri === field.sourceUri)?.metadata
      ?.snapshot;
    if (!source) continue;
    text.push(`${label} ${Number((value * multiplier).toPrecision(6))} ${unit}`);
    evidence.push({
      sourceUri: field.sourceUri,
      value: field.valueText,
      field: key,
      pointer: field.pointer,
      revision: source.revision,
      capturedAt: source.capturedAt,
    });
  }
  return text.length ? { text: text.join(' · '), evidence } : undefined;
}

/** Group only sibling images differing solely in a resolved echo index.
 * Shared events/JSON remain attached to the collection, never to an arbitrary echo.
 */
export async function groupEchoCollections(
  rows: readonly (DirectoryEntry | Acquisition)[],
  signal: AbortSignal,
): Promise<readonly (DirectoryEntry | Acquisition)[]> {
  return groupCollections(rows, signal, () => 'echo');
}

/** First qMRI slice: one linking axis per family. Other entities stay fixed. */
export async function groupVariantCollections(
  rows: readonly (DirectoryEntry | Acquisition)[],
  signal: AbortSignal,
): Promise<readonly (DirectoryEntry | Acquisition)[]> {
  const families = new Map<string, 'flip' | 'inv' | 'mt'>([
    ['VFA', 'flip'],
    ['IRT1', 'inv'],
    ['MTR', 'mt'],
  ]);
  return groupCollections(rows, signal, (suffix) => families.get(suffix));
}

async function groupCollections(
  rows: readonly (DirectoryEntry | Acquisition)[],
  signal: AbortSignal,
  linkingEntity: (suffix: string) => 'echo' | 'flip' | 'inv' | 'mt' | undefined,
): Promise<readonly (DirectoryEntry | Acquisition)[]> {
  const groups = new Map<
    string,
    { entity: 'echo' | 'flip' | 'inv' | 'mt'; variants: Acquisition[] }
  >();
  const shared = new Map<string, DirectoryEntry[]>();
  const blocked = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    if (i % 256 === 0) {
      await yieldTask();
      signal.throwIfAborted();
    }
    const row = rows[i];
    if ('image' in row && (row.echoes || row.collection)) continue;
    const entry = 'image' in row ? row.image : row;
    const parsed = candidate(entry);
    if (!parsed) {
      if (/\.nii(?:\.gz)?$/.test(entry.name)) return rows;
      continue;
    }
    const model = interpretEntry(entry);
    const entity = linkingEntity(parsed.suffix);
    if (!entity) continue;
    const variant = model.entities.find((item) => item.key === entity)?.value;
    const key = JSON.stringify([
      entry.datasetUri,
      entry.relativePath.split('/').slice(0, -1).join('/'),
      parsed.suffix === 'events' ? 'bold' : parsed.suffix,
      model.entities
        .filter((item) => item.key !== entity)
        .map((entity) => [entity.key, entity.value])
        .sort(([a], [b]) => a!.localeCompare(b!)),
    ]);
    if (
      'image' in row &&
      variant &&
      (entity === 'mt' ? /^(on|off)$/.test(variant) : /^[0-9]+$/.test(variant))
    ) {
      const items = groups.get(key) ?? { entity, variants: [] };
      items.variants.push(row);
      groups.set(key, items);
    } else if (['.nii', '.nii.gz'].includes(parsed.extension)) {
      blocked.add(key);
    } else if (
      !('image' in row) &&
      !variant &&
      (parsed.extension === '.json' || (parsed.suffix === 'events' && parsed.extension === '.tsv'))
    ) {
      const items = shared.get(key) ?? [];
      items.push(entry);
      shared.set(key, items);
    }
  }
  const replacements = new Map<Acquisition, Acquisition>();
  const removed = new Set<DirectoryEntry | Acquisition>();
  for (const [key, { entity, variants }] of groups) {
    const indices = variants.map((row) => {
      const value = interpretEntry(row.image).entities.find((item) => item.key === entity)!.value!;
      return entity === 'mt' ? value : BigInt(value).toString();
    });
    if (blocked.has(key) || variants.length < 2 || new Set(indices).size !== variants.length)
      continue;
    variants.sort((a, b) => compareLogicalEntries(a.image, b.image));
    const members = shared.get(key) ?? [];
    replacements.set(variants[0], {
      image: variants[0].image,
      members,
      ...(entity === 'echo' ? { echoes: variants } : { collection: { entity, variants } }),
    });
    for (const row of [...variants.slice(1), ...members]) removed.add(row);
  }
  return rows
    .filter((row) => !removed.has(row))
    .map((row) => ('image' in row ? (replacements.get(row) ?? row) : row));
}
