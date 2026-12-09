import {
  acquisitionCollection,
  acquisitionResourceLabel,
  projectAcquisitionRows,
  compareLogicalEntries,
  type Acquisition,
} from '../core/acquisitions';
import {
  isRootParticipant,
  linkedDerivativeDatasets,
  participantDerivativeLayout,
  type ParticipantDerivativeLayout,
} from '../core/participantData';
import * as vscode from 'vscode';
import { displayEntryLabel, displayFileDetails, displayFileType } from '../core/treeDescriptions';
import {
  DescriptionQueue,
  type DescriptionLoader,
  type DescriptionSnapshot,
} from '../core/descriptionQueue';
import { DatasetBrowser } from '../core/browser';
import { describeEntry, entryKey, orderEntries, type DirectoryEntry } from '../core/directory';
import { createTreeItem } from './treeItems';
import {
  treeEntryKey,
  type EntryElement,
  type OverviewElement,
  type TreeElement,
} from './treeElements';

// Re-export row contracts for callers that already consume the provider API.
export type { EntryElement, MessageElement, TreeElement } from './treeElements';

/** Own branch loading, row identity, parents and work lifetime; treeItems formats native rows. */
export class DatasetTreeProvider
  implements vscode.TreeDataProvider<TreeElement>, vscode.Disposable
{
  private readonly changes = new vscode.EventEmitter<TreeElement | undefined>();
  readonly onDidChangeTreeData = this.changes.event;
  private readonly elements = new Map<string, EntryElement>();
  // Filtered source choices must not reuse snapshots from the canonical derivatives tree.
  private readonly overviewBrowser: DatasetBrowser;
  private readonly overviews = new Map<
    string,
    { controller: AbortController; layout: Promise<ParticipantDerivativeLayout> }
  >();

  readonly descriptions?: DescriptionQueue;
  readonly summaries?: DescriptionQueue;
  private readonly acquisitions = new Map<string, EntryElement>();
  private readonly projections = new Map<string, AbortController>();
  constructor(
    readonly browser: DatasetBrowser,
    loadDescription?: DescriptionLoader,
    private readonly acceptsDescription: (entry: DirectoryEntry) => boolean = () => true,
    private readonly extensionUri: vscode.Uri = vscode.Uri.joinPath(
      vscode.Uri.file(__dirname),
      '..',
      '..',
    ),
    private readonly derivativeLinks: () => unknown = () => undefined,
    loadSummary?: DescriptionLoader,
  ) {
    this.overviewBrowser = new DatasetBrowser(browser.source);
    if (loadSummary)
      this.summaries = new DescriptionQueue(loadSummary, (entry) => {
        for (const key of [entryKey(entry), 'participant:' + entryKey(entry)]) {
          const row = this.acquisitions.get(key);
          if (row) this.changes.fire(row);
        }
      });
    if (loadDescription)
      this.descriptions = new DescriptionQueue(loadDescription, (entry) => {
        const element = this.elements.get(entryKey(entry));
        if (element) this.changes.fire(element);
        const acquisition = this.acquisitions.get(entryKey(entry));
        if (acquisition) this.changes.fire(acquisition);
      });
  }
  descriptionSnapshot(entry: DirectoryEntry): DescriptionSnapshot | undefined {
    return this.descriptions?.snapshot(entry);
  }
  refreshDescriptions(): void {
    this.descriptions?.clear();
    this.summaries?.clear();
    this.changes.fire(undefined);
  }

  element(entry: DirectoryEntry, inOverview?: true): EntryElement {
    const key = treeEntryKey(entry, inOverview);
    let element = this.elements.get(key);
    if (!element) {
      element = { type: 'entry', entry, inOverview };
      this.elements.set(key, element);
    }
    element.entry = entry;
    return element;
  }

  getTreeItem(element: TreeElement): vscode.TreeItem {
    return createTreeItem(element, {
      extensionUri: this.extensionUri,
      acceptsDescription: this.acceptsDescription,
      description: (entry) => this.descriptions?.request(entry),
      summary: (entry) => this.summaries?.request(entry),
    });
  }

  getParent(element: TreeElement): TreeElement | undefined {
    if (element.type === 'overview') return element.parent;
    if (element.type !== 'entry') return;
    if (element.overviewParent) return element.overviewParent;
    if (element.participantParent) return element.participantParent;
    if (element.acquisitionParent) return element.acquisitionParent;
    if (element.acquisition) return element.acquisition.parent;
    if (element.treeParent) return element.treeParent;
    if (element.inOverview || !isRootParticipant(element.entry)) return;
    const root = this.browser
      .datasets()
      .find((entry) => entry.datasetUri === element.entry.datasetUri);
    return root && this.element(root);
  }

  async getChildren(element?: TreeElement): Promise<TreeElement[]> {
    if (!element) return this.browser.datasets().map((entry) => this.element(entry));
    if (element.type === 'overview') return this.overview(element);
    if (element.type === 'entry' && element.derivativeOnly)
      return [
        {
          type: 'overview',
          parent: element,
          participant: element.participantParent!,
          session: element.entry.logical!.session,
        },
      ];
    const collection =
      element.type === 'entry' && element.acquisition && acquisitionCollection(element.acquisition);
    if (element.type === 'entry' && element.acquisition && collection) {
      const shared: EntryElement[] = element.acquisition.members.map((entry) => ({
        type: 'entry',
        entry,
        inOverview: element.inOverview,
        acquisitionParent: element,
        resourceLabel: collection.entity === 'echo' ? undefined : 'Shared JSON',
      }));
      const variants: EntryElement[] = collection.variants.map((acquisition) => {
        const key = treeEntryKey(acquisition.image, element.inOverview);
        let row = this.acquisitions.get(key);
        if (!row) {
          row = { type: 'entry', entry: acquisition.image, inOverview: element.inOverview };
          this.acquisitions.set(key, row);
        }
        row.entry = acquisition.image;
        row.ambiguousLabel = false;
        row.acquisition = {
          ...acquisition,
          parent: element,
          expanded: row.acquisition?.expanded ?? false,
        };
        row.resourceLabel = collection.variantLabel(acquisition);
        return row;
      });
      return [...shared, ...variants];
    }
    if (element.type === 'entry' && element.acquisition) {
      element.acquisition.expanded = true;
      this.summaries?.request(element.entry);
      const child = (entry: DirectoryEntry, label: string): EntryElement => ({
        type: 'entry',
        entry,
        inOverview: element.inOverview,
        resourceLabel: label,
        acquisitionParent: element,
      });
      return [
        child(element.entry, 'Image'),
        { ...child(element.entry, 'Acquisition metadata'), metadataAction: true },
        ...element.acquisition.members.map((entry) =>
          child(entry, acquisitionResourceLabel(entry)),
        ),
      ];
    }
    if (element.type !== 'entry' || element.entry.kind !== 'directory') return [];
    const entry = element.entry;
    const browser = element.inOverview ? this.overviewBrowser : this.browser;
    const listed = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: `BIDS Explorer: ${entry.name}`,
        cancellable: false,
      },
      () => browser.children(entry),
    );
    const children = element.sessionless
      ? listed.filter((child) => child.logical?.kind !== 'session')
      : listed;
    const labels = new Map<string, number>();
    const labelKey = (child: DirectoryEntry) =>
      JSON.stringify([
        displayEntryLabel(child),
        displayFileDetails(child),
        displayFileType(child) ?? describeEntry(child),
      ]);
    for (const child of children) {
      const key = labelKey(child);
      labels.set(key, (labels.get(key) ?? 0) + 1);
    }
    const snapshot = browser.snapshot(entry);
    const controller = new AbortController();
    const projectionKey = treeEntryKey(entry, element.inOverview);
    this.projections.get(projectionKey)?.abort();
    this.projections.set(projectionKey, controller);
    let ordered: readonly (DirectoryEntry | Acquisition)[];
    try {
      ordered = await projectAcquisitionRows(
        children,
        snapshot.coverage === 'complete',
        controller.signal,
      );
    } catch (error) {
      if (!controller.signal.aborted) throw error;
      ordered = children;
    } finally {
      if (this.projections.get(projectionKey) === controller)
        this.projections.delete(projectionKey);
    }
    const result: TreeElement[] = ordered.map((child) => {
      if ('image' in child) {
        const key =
          (acquisitionCollection(child) ? 'acquisition-collection:' : '') +
          treeEntryKey(child.image, element.inOverview);
        let row = this.acquisitions.get(key);
        if (!row) {
          row = { type: 'entry', entry: child.image, inOverview: element.inOverview };
          this.acquisitions.set(key, row);
        }
        row.entry = child.image;
        delete row.resourceLabel;
        row.ambiguousLabel = labels.get(labelKey(child.image))! > 1;
        row.acquisition = {
          ...child,
          parent: element,
          expanded: row.acquisition?.expanded ?? false,
        };
        return row;
      }
      const row = this.element(child, element.inOverview);
      row.ambiguousLabel = labels.get(labelKey(child))! > 1;
      return row;
    });
    if (
      !element.inOverview &&
      isRootParticipant(entry) &&
      this.browser.datasets().some((root) => root.datasetUri === entry.datasetUri)
    ) {
      try {
        const layout = await this.derivativeLayout(element);
        const rawSessions = new Set<string>();
        for (const row of result)
          if (
            row.type === 'entry' &&
            row.entry.logical?.kind === 'session' &&
            row.entry.logical.session
          ) {
            row.participantParent = element;
            rawSessions.add(row.entry.logical.session);
          }
        for (const [session, pipelines] of layout.sessions)
          if (!rawSessions.has(session)) {
            result.push({
              type: 'entry',
              entry: pipelines[0].branch,
              participantParent: element,
              derivativeOnly: true,
            });
          }
        const leaves = result.filter(
          (row) =>
            row.type !== 'entry' ||
            !!row.entry.metadataVersions ||
            (row.entry.kind !== 'directory' && !row.acquisition),
        );
        const branches = result.filter(
          (row): row is EntryElement =>
            row.type === 'entry' &&
            !row.entry.metadataVersions &&
            (row.entry.kind === 'directory' || !!row.acquisition),
        );
        const byKey = new Map(branches.map((row) => [entryKey(row.entry), row]));
        const sorted = await orderEntries(
          branches.map((row) =>
            row.acquisition ? { ...row.entry, kind: 'directory' as const } : row.entry,
          ),
          controller.signal,
          true,
          (a, b) =>
            compareLogicalEntries(byKey.get(entryKey(a))!.entry, byKey.get(entryKey(b))!.entry),
        );
        result.splice(
          0,
          result.length,
          ...leaves,
          ...sorted.map((entry) => byKey.get(entryKey(entry))!),
        );
        if (layout.sessionless.length)
          result.push({ type: 'overview', parent: element, participant: element });
        for (const issue of layout.issues)
          result.push({ type: 'message', action: 'coverage', parent: element, message: issue });
      } catch (error) {
        result.push({
          type: 'message',
          action: 'retry',
          parent: element,
          message:
            'Derivative session lookup interrupted or unavailable. Click to retry. ' +
            String(error),
        });
      }
    } else if (element.participantParent && entry.logical?.session) {
      try {
        const layout = await this.derivativeLayout(element.participantParent);
        if (layout.sessions.has(entry.logical.session))
          result.push({
            type: 'overview',
            parent: element,
            participant: element.participantParent,
            session: entry.logical.session,
          });
      } catch (error) {
        result.push({
          type: 'message',
          action: 'retry',
          parent: element,
          message:
            'Derivative session lookup interrupted or unavailable. Click to retry. ' +
            String(error),
        });
      }
    }
    if (snapshot.error)
      result.push({
        type: 'message',
        action: 'retry',
        parent: element,
        message: `Could not list folder: ${snapshot.error.code}: ${snapshot.error.message}. Click to retry.`,
      });
    else if (snapshot.coverage === 'unknown')
      result.push({
        type: 'message',
        action: 'retry',
        parent: element,
        message: 'Listing canceled. Click to retry.',
      });
    if (snapshot.paging?.previous)
      result.push({
        type: 'message',
        action: 'previousPage',
        parent: element,
        message: `Previous page · currently page ${snapshot.paging.page}`,
      });
    if (snapshot.paging?.next)
      result.push({
        type: 'message',
        action: 'nextPage',
        parent: element,
        message: `Next page · currently page ${snapshot.paging.page}`,
      });
    else if (snapshot.paging && snapshot.paging.page > 1)
      result.push({
        type: 'message',
        action: 'coverage',
        parent: element,
        message: `Page ${snapshot.paging.page} · end of listing`,
      });
    if (snapshot.paging?.failures)
      result.push({
        type: 'message',
        action: 'coverage',
        parent: element,
        message: `Partial coverage · ${snapshot.paging.failures} SquashFS source(s) unavailable`,
      });
    if (snapshot.coverage === 'complete' && snapshot.physicalChildCount && result.length === 0) {
      result.push({
        type: 'message',
        action: 'fileExplorer',
        parent: element,
        message: 'No recognized BIDS entries here. Click to show all files in File Explorer.',
      });
    }
    return result;
  }

  private derivativeLayout(participant: EntryElement): Promise<ParticipantDerivativeLayout> {
    const entry = participant.entry;
    const root = this.browser.datasets().find((dataset) => dataset.datasetUri === entry.datasetUri);
    if (!root) return Promise.resolve({ sessions: new Map(), sessionless: [], issues: [] });
    const key = entryKey(entry);
    const existing = this.overviews.get(key);
    if (existing) return existing.layout;
    const controller = new AbortController();
    const layout = vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: `BIDS Explorer: Finding derivative sessions for ${entry.name}`,
      },
      async () => {
        const links = linkedDerivativeDatasets(
          root,
          this.browser.datasets(),
          this.derivativeLinks(),
        );
        const result = await participantDerivativeLayout(
          this.browser.source,
          root,
          entry,
          controller.signal,
          links.roots,
        );
        return { ...result, issues: [...links.issues, ...result.issues] };
      },
    );
    this.overviews.set(key, { controller, layout: Promise.resolve(layout) });
    return Promise.resolve(layout);
  }

  private async overview(element: OverviewElement): Promise<TreeElement[]> {
    try {
      const layout = await this.derivativeLayout(element.participant);
      const pipelines =
        element.session === undefined
          ? layout.sessionless
          : (layout.sessions.get(element.session) ?? []);
      return pipelines.map(({ name, branch }) => ({
        type: 'entry',
        entry: branch,
        inOverview: true,
        groupLabel: name,
        overviewParent: element,
        sessionless: element.session === undefined ? true : undefined,
      }));
    } catch (error) {
      return [
        {
          type: 'message',
          action: 'retry',
          parent: element.participant,
          message: 'Could not inspect derivative sessions. Click to retry. ' + String(error),
        },
      ];
    }
  }

  private clearOverviews(): boolean {
    const changed = this.overviews.size > 0;
    for (const work of this.overviews.values()) work.controller.abort();
    this.overviews.clear();
    return changed;
  }

  snapshot(element: EntryElement) {
    return (element.inOverview ? this.overviewBrowser : this.browser).snapshot(element.entry);
  }

  async nextPage(element: EntryElement, direction: 'next' | 'previous' = 'next'): Promise<void> {
    const browser = element.inOverview ? this.overviewBrowser : this.browser;
    const previous = browser.snapshot(element.entry).children;
    await browser.nextPage(element.entry, direction);
    const current = browser.snapshot(element.entry).children;
    if (current !== previous) {
      for (const row of previous) this.elements.delete(treeEntryKey(row, element.inOverview));
    }
    this.changes.fire(element);
  }

  refresh(element?: TreeElement): void {
    const target =
      element?.type === 'message' || element?.type === 'overview' ? element.parent : element;
    if (target?.acquisition) {
      this.refresh(target.acquisition.parent);
      return;
    }
    if (target?.acquisitionParent) {
      this.refresh(target.acquisitionParent.acquisition!.parent);
      return;
    }
    for (const controller of this.projections.values()) controller.abort();
    this.descriptions?.clear(target?.entry);
    this.summaries?.clear(target?.entry);
    if (target?.inOverview) {
      this.overviewBrowser.refresh(target.entry);
      this.changes.fire(target);
      return;
    }
    this.browser.refresh(target?.entry);
    this.overviewBrowser.refresh(target?.entry, false);
    const overviewChanged = this.clearOverviews();
    this.changes.fire(overviewChanged ? undefined : target);
  }

  registrationChanged(): void {
    const datasets = new Set(this.browser.datasets().map((entry) => entry.datasetUri));
    const removed = new Map<string, DirectoryEntry>();
    for (const [key, element] of this.elements)
      if (!datasets.has(element.entry.datasetUri)) {
        removed.set(element.entry.datasetUri, element.entry);
        this.elements.delete(key);
      }
    for (const [key, row] of this.acquisitions)
      if (!datasets.has(row.entry.datasetUri)) this.acquisitions.delete(key);
    for (const entry of removed.values()) {
      this.summaries?.clear({ ...entry, relativePath: '' });
      this.descriptions?.clear({ ...entry, relativePath: '' });
      this.overviewBrowser.remove(entry);
    }
    this.clearOverviews();
    this.changes.fire(undefined);
  }

  cancelPending(): void {
    for (const controller of this.projections.values()) controller.abort();
    for (const work of this.overviews.values()) work.controller.abort();
    this.overviewBrowser.cancel();
    this.browser.cancel();
    this.descriptions?.cancel();
    this.summaries?.cancel();
  }

  dispose(): void {
    for (const controller of this.projections.values()) controller.abort();
    this.projections.clear();
    this.clearOverviews();
    this.overviewBrowser.cancel();
    this.browser.cancel();
    this.descriptions?.clear();
    this.summaries?.clear();
    this.acquisitions.clear();
    this.elements.clear();
    this.changes.dispose();
  }
}
