import * as vscode from 'vscode';
import { acquisitionCollection } from '../core/acquisitions';
import { entryArchiveUri } from '../core/archiveUri';
import { describeEntry, entryKey, type DirectoryEntry } from '../core/directory';
import type { DescriptionSnapshot } from '../core/descriptionQueue';
import {
  directoryIcons,
  displayEntryLabel,
  displayFileDetails,
  displayFileType,
  type TreeDescription,
} from '../core/treeDescriptions';
import { isNiftiFileName, niftiIcon } from './niftiPreview';
import { isHistoryFile } from './historyPreview';
import { isParticipantsTable, isSummaryTable } from './tablePreview';
import { isJsonMetadata } from './metadataPreview';
import { isGradientFile } from './gradientPreview';
import { treeEntryKey, type TreeElement } from './treeElements';

interface TreeItemOptions {
  readonly extensionUri: vscode.Uri;
  readonly acceptsDescription: (entry: DirectoryEntry) => boolean;
  // Queue lookups may schedule bounded background work; never await IO while formatting a row.
  readonly description: (entry: DirectoryEntry) => DescriptionSnapshot | undefined;
  readonly summary: (entry: DirectoryEntry) => DescriptionSnapshot | undefined;
}

/** Format one native row. Loading, cached row identity and disposal belong to the provider. */
export function createTreeItem(element: TreeElement, options: TreeItemOptions): vscode.TreeItem {
  if (element.type === 'overview') {
    const item = new vscode.TreeItem(
      element.session === undefined ? 'Derivatives without a session' : 'Derivatives',
      vscode.TreeItemCollapsibleState.Collapsed,
    );
    item.id =
      'overview:' +
      entryKey(element.participant.entry) +
      ':' +
      JSON.stringify(element.session ?? null);
    item.contextValue = 'participantOverview';
    item.accessibilityInformation = {
      label:
        element.session === undefined
          ? 'Derivatives without a session'
          : `Derivatives for session ${element.session}`,
    };
    item.iconPath = new vscode.ThemeIcon('git-branch');
    item.tooltip =
      element.session === undefined
        ? 'Processing outputs without a recorded session identifier, including explicitly linked derivative datasets.'
        : 'Processing outputs with this exact session identifier, including explicitly linked derivative datasets.';
    return item;
  }
  if (element.type === 'message') {
    const item = new vscode.TreeItem(element.message);
    item.contextValue = 'message';
    item.iconPath = new vscode.ThemeIcon('warning');
    if (element.action === 'coverage') return item;
    if (element.action === 'nextPage' || element.action === 'previousPage') {
      const previous = element.action === 'previousPage';
      item.iconPath = new vscode.ThemeIcon(previous ? 'arrow-left' : 'arrow-right');
      item.command = {
        command: previous ? 'bidsExplorer.previousPage' : 'bidsExplorer.nextPage',
        title: previous ? 'Previous page' : 'Next page',
        arguments: [element.parent],
      };
      return item;
    }
    item.command = {
      command:
        element.action === 'retry' ? 'bidsExplorer.refresh' : 'bidsExplorer.showInFileExplorer',
      title: element.action === 'retry' ? 'Retry listing' : 'Show Dataset in File Explorer',
      arguments: [element.parent],
    };
    return item;
  }
  const { entry } = element;
  if (element.metadataAction) {
    const item = new vscode.TreeItem('Acquisition metadata');
    item.id = 'effective:' + treeEntryKey(entry, element.inOverview);
    item.iconPath = new vscode.ThemeIcon('info');
    item.description = 'Including inherited values';
    item.command = {
      command: 'bidsExplorer.inspectMetadata',
      title: 'Inspect Acquisition Metadata',
      arguments: [element],
    };
    return item;
  }
  const isDirectory = entry.kind === 'directory';
  const isNifti = entry.kind === 'file' && isNiftiFileName(entry.name);
  const fileDetails = displayFileDetails(entry);
  const item = new vscode.TreeItem(
    element.resourceLabel ??
      element.groupLabel ??
      (element.ambiguousLabel ? entry.name : displayEntryLabel(entry)),
    isDirectory || element.acquisition
      ? vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None,
  );
  item.id =
    (element.derivativeOnly
      ? 'derivative-session:' + entryKey(element.participantParent!.entry) + ':'
      : '') +
    (element.acquisition && acquisitionCollection(element.acquisition)
      ? 'acquisition-collection:'
      : element.acquisition
        ? 'acquisition:'
        : element.acquisitionParent
          ? 'resource:'
          : '') +
    treeEntryKey(entry, element.inOverview);
  if (entry.metadataVersions) {
    const description = entry.name === 'dataset_description.json';
    item.contextValue = description ? 'datasetDescriptionVersions' : 'metadataVersions';
    item.description = [
      fileDetails,
      displayFileType(entry) ?? 'Metadata',
      `${entry.metadataVersions.length} shard sources`,
    ]
      .filter(Boolean)
      .join(' · ');
    item.iconPath = new vscode.ThemeIcon('files');
    item.tooltip = description
      ? 'Open the combined dataset description or expand to inspect each shard.'
      : 'Expand to inspect the original from each shard.';
    if (description)
      item.command = {
        command: 'bidsExplorer.openFile',
        title: 'Compare Dataset Descriptions',
        arguments: [element],
      };
    return item;
  }
  const squashfs = entry.archive?.format === 'squashfs';
  item.resourceUri = vscode.Uri.parse(
    entry.archive && entry.kind === 'file' ? entryArchiveUri(entry) : entry.uri,
  );
  item.contextValue =
    entry.relativePath === '' ? 'dataset' : isDirectory ? 'directory' : entry.kind;
  if (entry.kind === 'file' && isGradientFile(item.resourceUri)) item.contextValue = 'gradient';
  if (entry.kind === 'file' && isJsonMetadata(item.resourceUri)) item.contextValue = 'metadata';
  if (entry.kind === 'file' && isSummaryTable(item.resourceUri)) item.contextValue = 'summaryTable';
  if (entry.kind === 'file' && isParticipantsTable(item.resourceUri))
    item.contextValue = 'participants';
  if (entry.kind === 'file' && isHistoryFile(item.resourceUri)) item.contextValue = 'history';
  if (entry.archive && isNifti) item.contextValue = 'archiveImage';
  item.description = displayFileType(entry) ?? describeEntry(entry);
  item.tooltip = readableTooltip(entry);
  if (isDirectory)
    item.iconPath = new vscode.ThemeIcon(directoryIcons[describeEntry(entry)] ?? 'folder');
  else if (entry.kind !== 'file') {
    item.iconPath = new vscode.ThemeIcon('link');
    item.description = `${entry.kind} · not followed`;
  } else
    item.command = { command: 'bidsExplorer.openFile', title: 'Open file', arguments: [element] };
  if (entry.archive) {
    const tar = entry.archive.format === 'tar';
    const label = squashfs ? 'SquashFS' : tar ? 'Tar' : 'ZIP';
    if (entry.kind === 'file') {
      const type = displayFileType(entry) ?? 'File';
      item.description =
        type + (entry.archive.conflict || entry.logical?.conflict ? ' · source conflict' : '');
      if (squashfs && entry.logical?.conflict)
        item.description = `${type} · ${entry.archive.containerPath}`;
      item.iconPath = new vscode.ThemeIcon('file');
    } else if (entry.archive.memberPath === '')
      item.description = `${label} · expand to index contents`;
    item.tooltip = new vscode.MarkdownString('', false);
    item.tooltip.appendText(
      entry.name +
        `\n\n${label} member: ` +
        (entry.archive.memberPath || '(index not expanded)') +
        '\n\nSource: ' +
        entry.archive.sourceUri +
        '\n\nRead-only archive source. Selected MRI images use a checked private cache; text previews read bounded members.',
    );
  }
  if (isNifti) item.iconPath = niftiIcon(options.extensionUri);
  else if (entry.name.endsWith('.edf')) item.iconPath = new vscode.ThemeIcon('pulse');
  else if (displayFileType(entry))
    item.iconPath = new vscode.ThemeIcon(entry.name.endsWith('.json') ? 'json' : 'list-flat');
  if (entry.logical && entry.logical.kind !== 'resource') {
    item.description = describeEntry(entry) + (entry.logical.conflict ? ' · source conflict' : '');
    item.tooltip = new vscode.MarkdownString('', false);
    item.tooltip.appendText(
      entry.name +
        '\n\nLogical navigation over ' +
        entry.logical.sources.length +
        ' physical source choice(s). Archive names provide provisional placement; contents are indexed on expansion. Show Source Details for original paths and coverage.',
    );
  }
  if (!entry.archive && entry.logical?.conflict && entry.kind !== 'directory')
    item.description = `${displayFileType(entry) ?? 'File'} · source conflict`;
  if (element.groupLabel) {
    item.description = 'Pipeline';
    item.iconPath = new vscode.ThemeIcon('settings-gear');
  }
  if (
    !element.groupLabel &&
    !element.acquisitionParent &&
    !entry.archive &&
    options.acceptsDescription(entry)
  ) {
    const metadata = options.description(entry);
    if (metadata?.description) {
      item.description =
        entry.relativePath === ''
          ? metadata.description.text
          : `${displayFileType(entry) ?? describeEntry(entry)} · ${metadata.description.text}`;
      item.tooltip = readableTooltip(entry, metadata.description);
    }
  }
  if (
    fileDetails &&
    !element.resourceLabel &&
    !element.groupLabel &&
    !element.ambiguousLabel &&
    !element.acquisitionParent
  )
    item.description = `${fileDetails} · ${item.description}`;
  const tableType = displayFileType(entry);
  if (
    typeof item.label === 'string' &&
    tableType === item.label + ' table' &&
    typeof item.description === 'string'
  )
    item.description = item.description.replace(tableType, 'Table');
  if (isDirectory && item.label === item.description) item.description = undefined;
  if (element.derivativeOnly) item.description = 'Session · derivative sources';
  const collection = element.acquisition && acquisitionCollection(element.acquisition);
  if (collection) {
    item.command = undefined;
    item.resourceUri = undefined;
    item.contextValue = collection.entity === 'echo' ? 'echoCollection' : 'acquisitionCollection';
    item.description = [displayFileDetails(entry, [collection.entity]), collection.description]
      .filter(Boolean)
      .join(' · ');
    item.iconPath = new vscode.ThemeIcon('folder');
    item.tooltip = new vscode.MarkdownString('', false);
    item.tooltip.appendText(
      'Acquisition collection. Shared resources are shown first; expand each variant for its own image and metadata. Indices are labels, not measured angles or times. Grouping does not establish protocol completeness.',
    );
    for (const echo of collection.variants)
      item.tooltip.appendText(
        '\n\n' +
          echo.image.name +
          '\n' +
          (echo.image.archive ? entryArchiveUri(echo.image) : echo.image.uri),
      );
  } else if (element.acquisition) {
    item.contextValue = isNifti && entry.archive ? 'archiveImage' : 'file';
    const summary = element.acquisition.expanded ? options.summary(entry) : undefined;
    if (summary?.description) {
      item.description = `${item.description} · ${summary.description.text}`;
      const tooltip = item.tooltip;
      tooltip.appendText('\n\nAcquisition summary: ' + summary.description.text);
      for (const source of summary.description.evidence)
        tooltip.appendText('\n' + source.field + ' from ' + source.sourceUri);
    }
  }
  return item;
}

/** Static formatting with escaped data; full paths and provenance stay in Source Details. */
function readableTooltip(
  entry: DirectoryEntry,
  description?: TreeDescription,
): vscode.MarkdownString {
  const tooltip = new vscode.MarkdownString('', false);
  tooltip.isTrusted = false;
  tooltip.supportHtml = false;
  const shorten = (value: string, limit: number): string => {
    const text = value.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim();
    return text.slice(0, limit) + (text.length > limit ? '…' : '');
  };
  tooltip.appendMarkdown('**');
  tooltip.appendText(shorten(entry.name, 120));
  tooltip.appendMarkdown('**\n\n');
  if (description) {
    tooltip.appendText(
      shorten(
        description.evidence.map((source) => source.value).join(' · ') || description.text,
        400,
      ),
    );
    tooltip.appendMarkdown('\n\n');
  }
  const role =
    entry.kind === 'directory'
      ? describeEntry(entry)
      : entry.kind === 'symlink'
        ? 'Symbolic link · not followed'
        : isNiftiFileName(entry.name)
          ? 'NIfTI image'
          : entry.name.endsWith('.json')
            ? 'JSON metadata'
            : entry.name.endsWith('.tsv')
              ? 'BIDS table'
              : 'File';
  tooltip.appendText(role);
  tooltip.appendMarkdown('\n\n');
  const location =
    entry.kind === 'directory'
      ? entry.relativePath
      : entry.relativePath.split('/').slice(0, -1).join('/');
  tooltip.appendText('Location: ' + shorten(location || 'Dataset root', 180));
  if (description) {
    const sources = [
      ...new Set(
        description.evidence.map((source) => {
          const name = vscode.Uri.parse(source.sourceUri).path.split('/').at(-1)!;
          return name + (source.line ? ', line ' + source.line : '');
        }),
      ),
    ];
    for (const source of sources) {
      tooltip.appendMarkdown('\n\n');
      tooltip.appendText('Source: ' + shorten(source, 180));
    }
  }
  tooltip.appendMarkdown('\n\n');
  tooltip.appendText('Show Source Details for full paths and provenance.');
  // appendText uses nonbreaking spaces; ordinary spaces keep descriptions naturally wrappable.
  tooltip.value = tooltip.value.replace(/&nbsp;/g, ' ');
  return tooltip;
}
