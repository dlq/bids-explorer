import type { Acquisition } from '../core/acquisitions';
import { entryKey, type DirectoryEntry } from '../core/directory';

/** Native tree rows retain UI parents separately from logical/physical source identity. */
export interface EntryElement {
  readonly type: 'entry';
  entry: DirectoryEntry;
  readonly inOverview?: true;
  readonly groupLabel?: string;
  readonly overviewParent?: OverviewElement;
  participantParent?: EntryElement;
  treeParent?: EntryElement;
  derivativeOnly?: true;
  sessionless?: true;
  ambiguousLabel?: boolean;
  acquisition?: Acquisition & { parent: EntryElement; expanded: boolean };
  resourceLabel?: string;
  metadataAction?: true;
  acquisitionParent?: EntryElement;
}
export interface MessageElement {
  readonly type: 'message';
  readonly action: 'retry' | 'fileExplorer' | 'nextPage' | 'previousPage' | 'coverage';
  readonly parent: EntryElement;
  readonly message: string;
}
export interface OverviewElement {
  readonly type: 'overview';
  readonly parent: EntryElement;
  readonly participant: EntryElement;
  readonly session?: string;
}
export type TreeElement = EntryElement | MessageElement | OverviewElement;

export function treeEntryKey(entry: DirectoryEntry, inOverview?: true): string {
  return (inOverview ? 'participant:' : '') + entryKey(entry);
}
