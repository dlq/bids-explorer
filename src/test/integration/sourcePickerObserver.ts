import assert from 'node:assert/strict';
import type * as vscode from 'vscode';
import * as pickers from '../../ui/sourcePicker';

// Observe real VS Code focus through the extension's picker options. Restore the
// CommonJS exports after each serial test, including on assertion failures.
export function observeSourcePickers() {
  const original = {
    pickWithCancellation: pickers.pickWithCancellation,
    chooseSource: pickers.chooseSource,
  };
  let focus: { title?: string; detail?: string } | undefined;
  function observe(options: vscode.QuickPickOptions): vscode.QuickPickOptions {
    focus = undefined;
    return {
      ...options,
      onDidSelectItem(item) {
        focus = {
          title: options.title,
          detail: typeof item === 'string' ? undefined : item.detail,
        };
        options.onDidSelectItem?.(item);
      },
    };
  }
  const pickWithCancellation: typeof pickers.pickWithCancellation = (items, options, signal) =>
    original.pickWithCancellation(items, observe(options), signal);
  const chooseSource: typeof pickers.chooseSource = (entries, options, signal, label) =>
    original.chooseSource(entries, observe(options), signal, label);
  Object.assign(pickers, { pickWithCancellation, chooseSource });
  return {
    async waitFor(title: string, archive = false) {
      const deadline = Date.now() + 5000;
      while (focus?.title !== title || (archive && !focus.detail?.includes('(member '))) {
        assert.ok(
          Date.now() < deadline,
          `Expected ${title} ${archive ? 'archive' : ''} focus, got ${JSON.stringify(focus)}`,
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      focus = undefined;
    },
    dispose() {
      Object.assign(pickers, original);
    },
  };
}
