import type { DirectoryEntry } from '../../src/core/directory.js';
import { parseJsonMetadata } from '../../src/core/metadata.js';
import { parseTable } from '../../src/core/tables.js';
import {
  descriptionPlan,
  jsonDescription,
  tableDescription,
  taskDescription,
  type DescriptionOptions,
  type TreeDescription,
} from '../../src/core/treeDescriptions.js';
import type { WebDataset } from './provider.js';

export async function describeWebEntry(
  dataset: WebDataset,
  entry: DirectoryEntry,
  options: DescriptionOptions,
  signal: AbortSignal,
): Promise<TreeDescription | undefined> {
  const plan = descriptionPlan(entry, options);
  if (!plan) return;
  if (plan.kind === 'task')
    return taskDescription(
      (await dataset.inspect(dataset.member(entry), signal, entry.datasetUri)).result,
    );

  const parts = entry.relativePath ? entry.relativePath.split('/') : [];
  const scopeDepth = plan.boundary ? plan.boundary.split('/').length : 0;
  let directory = dataset.browser.datasets().find((root) => root.datasetUri === entry.datasetUri)!;
  let scopedRows: readonly DirectoryEntry[] = [];
  const ancestors = new Map<string, readonly DirectoryEntry[]>();
  let scope = plan.boundary;
  for (let depth = 0; depth <= parts.length; depth++) {
    const { entries, coverage } = await dataset.listBranch(directory, signal);
    if (coverage !== 'complete') return;
    const markers = entries.filter(
      (row) => row.name === 'dataset_description.json' && row.kind === 'file',
    );
    if (depth >= scopeDepth && markers.length > 1) return;
    if (depth === scopeDepth || (depth > scopeDepth && markers.length)) {
      scopedRows = entries;
      scope = directory.relativePath;
    }
    ancestors.set(directory.relativePath, entries);
    if (depth === parts.length) break;
    const next = entries.filter((row) => row.name === parts[depth]);
    if (next.length !== 1 || next[0].kind !== 'directory') return;
    directory = next[0];
  }

  if (plan.kind === 'dataset') {
    const marker = scopedRows.find(
      (row) => row.name === 'dataset_description.json' && row.kind === 'file',
    );
    return (
      marker &&
      jsonDescription(await parseJsonMetadata(await dataset.text(marker, signal), signal), 'Name')
    );
  }
  if (scope === entry.relativePath) return;

  const descriptions: TreeDescription[] = [];
  async function add(
    rows: readonly DirectoryEntry[],
    name: string,
    id: string,
    value: string,
    column: string,
  ) {
    if (!column) return;
    const tables = rows.filter((row) => row.name === name && row.kind === 'file');
    if (tables.length !== 1) return;
    const table = tables[0];
    const dictionaries = rows.filter(
      (row) => row.name === name.replace(/\.tsv$/, '.json') && row.kind === 'file',
    );
    if (dictionaries.length > 1) return;
    // Participants dictionaries are sibling-only. Sessions use inherited dictionaries.
    const metadata =
      id === 'participant_id' && dictionaries.length
        ? await parseJsonMetadata(await dataset.text(dictionaries[0], signal), signal)
        : undefined;
    if (metadata?.duplicateKeys.length) return;
    const inherited =
      id === 'session_id'
        ? (await dataset.inspect(dataset.member(table), signal, table.datasetUri)).result
        : undefined;
    if (inherited?.status === 'unresolved') return;
    const fields = metadata?.fields ?? inherited?.fields.map(({ value }) => value) ?? [];
    const label = tableDescription(
      await parseTable(await dataset.text(table, signal), signal, id),
      id,
      value,
      column,
      fields,
    );
    if (label)
      descriptions.push({
        ...label,
        relatedSources: metadata
          ? [metadata.snapshot]
          : (inherited?.sources.flatMap((source) =>
              source.metadata ? [source.metadata.snapshot] : [],
            ) ?? []),
      });
  }
  if (plan.kind !== 'session')
    await add(
      scopedRows,
      'participants.tsv',
      'participant_id',
      'sub-' + plan.subject,
      options.participantColumn,
    );
  if (plan.session && options.sessionColumn) {
    const subject = 'sub-' + plan.subject;
    const index = parts
      .map(
        (part, i) =>
          i >= scope.split('/').filter(Boolean).length &&
          (part === subject || part === subject + '_ses-' + plan.session),
      )
      .lastIndexOf(true);
    if (index >= 0)
      await add(
        ancestors.get(parts.slice(0, index + 1).join('/')) ?? [],
        subject + '_sessions.tsv',
        'session_id',
        'ses-' + plan.session,
        options.sessionColumn,
      );
  }
  return descriptions.length
    ? {
        text: descriptions.map(({ text }) => text).join(' · '),
        evidence: descriptions.flatMap(({ evidence }) => evidence),
        relatedSources: descriptions.flatMap(({ relatedSources }) => relatedSources ?? []),
      }
    : undefined;
}
