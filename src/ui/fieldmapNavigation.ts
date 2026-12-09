import * as vscode from 'vscode';
import type { DirectoryEntry } from '../core/directory';
import { collectFieldmapNavigation } from '../sources/fieldmapNavigation';
import type { LogicalMetadataSource } from '../sources/logicalInheritance';
import { withCancellation } from './cancellation';
import { chooseSource, pickWithCancellation } from './sourcePicker';

/** Field-map UI owns choices only; the workspace source owns bounded IO and revision guards. */
export async function showFieldmapLinks(
  source: LogicalMetadataSource,
  selection: DirectoryEntry,
  controller: AbortController,
  registered: () => boolean,
  open: (entry: DirectoryEntry) => Promise<unknown>,
): Promise<void> {
  const result = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'Checking recorded field-map links',
      cancellable: true,
    },
    (_, token) =>
      withCancellation(token, controller, (signal) =>
        collectFieldmapNavigation(source, selection, signal),
      ),
  );
  const signal = controller.signal;
  if (!result.links.length) {
    void vscode.window.showInformationMessage(
      result.issues[0] ??
        'No IntendedFor, B0FieldSource or B0FieldIdentifier links are recorded for this acquisition.',
    );
    return;
  }
  const chosen = await pickWithCancellation(
    result.links.map((link) => ({
      label: `${link.field}: ${link.reference}`,
      description: `${link.status} · ${link.candidates.length} matching sources`,
      detail: `Recorded in ${link.recorded.sources.map((source) => source.entry.relativePath).join(', ')}. ${result.issues.join(' ')}`,
      link,
    })),
    {
      title: 'Recorded field-map links',
      placeHolder: 'Choose a recorded relationship to inspect its matching scans',
      matchOnDescription: true,
      matchOnDetail: true,
    },
    signal,
  );
  if (!chosen) return;
  if (!chosen.link.candidates.length) {
    void vscode.window.showInformationMessage(
      `This recorded link is ${chosen.link.status}. No scan can be opened from the checked scope. Named external datasets are not followed automatically.`,
    );
    return;
  }
  const target = await chooseSource(
    chosen.link.candidates.map(({ entry }) => entry),
    {
      title: 'Open linked scan',
      placeHolder: `${chosen.link.status}. Choose the exact physical source to open.`,
    },
    signal,
    (entry) => entry.relativePath,
  );
  if (!target) return;
  await result.verify();
  if (!registered()) throw new Error('The dataset is no longer registered.');
  await open(target);
}
