import * as vscode from 'vscode';
import type { DirectoryEntry } from '../core/directory';

/** Native pickers share the cancellation lifetime of the operation that requested them. */
export async function pickWithCancellation<T extends vscode.QuickPickItem>(
  items: readonly T[],
  options: vscode.QuickPickOptions,
  signal: AbortSignal,
): Promise<T | undefined> {
  signal.throwIfAborted();
  const cancellation = new vscode.CancellationTokenSource();
  const cancel = () => cancellation.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await vscode.window.showQuickPick(items, options, cancellation.token);
  } finally {
    signal.removeEventListener('abort', cancel);
    cancellation.dispose();
  }
}

export async function chooseSource(
  entries: readonly DirectoryEntry[],
  options: vscode.QuickPickOptions,
  signal: AbortSignal,
  label: (entry: DirectoryEntry) => string = (entry) => entry.name,
): Promise<DirectoryEntry | undefined> {
  const selected = await pickWithCancellation(
    entries.map((entry) => ({
      label: label(entry),
      description: entry.archive?.sourceUri ?? entry.uri,
      detail: entry.archive
        ? `${entry.archive.memberPath} (member ${entry.archive.memberIndex ?? 'directory'})`
        : 'Loose file',
      entry,
    })),
    { matchOnDescription: true, matchOnDetail: true, ...options },
    signal,
  );
  return selected?.entry;
}
