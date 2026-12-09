# Your first code contribution

You can contribute without access to a research server, private data, BrainBrowser or CBRAIN. The ordinary extension tests use small synthetic studies. For feedback, documentation and dataset examples, start with [Contributing](../CONTRIBUTING.md); programming is optional.

## Get a working checkout

Fork and clone the repository using your preferred Git client, then open the checkout in VS Code. Install the Node version in `.nvmrc` and run these commands in the checkout's terminal:

```sh
npm ci
npm run check
```

With nvm, use `nvm install` and `nvm use` to select Node first. Security checks also require [uv](../SECURITY.md#development-checks). See the [development guide](DEVELOPMENT.md) for prerequisites and troubleshooting details.

Press **F5**, choosing **Run BIDS Explorer**. A separate Extension Development Host opens the checked-in synthetic study. Expand **BIDS** and participant **01** to see how logical labels relate to files. Stop debugging when finished to close that window. The normal workspace is your code checkout; the development host is where you try the extension.

Read the short [project context](../PROJECT.md). Use the [code map](CODE_MAP.md) to find your task and the [contract examples](CONTRACTS.md) when working with sources or asynchronous results. Before implementing a feature, read its plan/issue and the relevant research; historical evidence is reference material, not a prerequisite for this practice exercise.

## Practice with a logical-label regression

This exercise adds a test for existing behavior; it does not require changing the product or any dataset. A useful first issue may instead concern wording, keyboard navigation, a reproduction or an uncovered edge case. Agree on an actual behavior change in its issue before implementing it.

1. Open [src/core/treeDescriptions.ts](../src/core/treeDescriptions.ts) and find `displayEntryLabel`. It supplies readable labels, while `displayFileDetails` keeps task/run details separate. Native tree items and the web component consume these shared functions.
2. Open [src/test/unit/treeDescriptions.test.ts](../src/test/unit/treeDescriptions.test.ts). Its local `entry` helper creates a source record in memory. No file read, archive extraction or download is involved.
3. Add this test beside the existing label cases:

```ts
void test('T1 labels stay readable across sessions without changing source paths', () => {
  for (const path of [
    'sub-001/ses-baseline/anat/sub-001_ses-baseline_T1w.nii',
    'sub-002/ses-followup/anat/sub-002_ses-followup_T1w.nii.gz',
  ]) {
    const source = entry(path, 'file');
    const originalUri = source.uri;
    assert.equal(displayEntryLabel(source), 'T1-weighted');
    assert.equal(source.relativePath, path);
    assert.equal(source.uri, originalUri);
  }
});
```

Run just that suite while iterating:

```sh
npm run build
node --test out/test/unit/treeDescriptions.test.js
```

Temporarily change the expected label in your new assertion and rerun it to see a useful failure; restore the correct assertion afterward. Do not update expectations simply to hide an unexpected result. Test files are compiled to `out/`; edit the TypeScript in `src/`, never the generated JavaScript.

For a real label change, include the smallest synthetic case that demonstrates the intended result and preserves exact source identity. Check ambiguous names and shared consumers as appropriate. Avoid adding the practice test unchanged just to produce a pull request: contribute a useful new case or an agreed improvement.

## Prepare a reviewable change

Run `npm run format`, then `npm run check`. For behavior changes, also run `npm run test:integration`, `npm run security` and `npm audit --audit-level=high`. Integration tests download their own VS Code on first use and need a graphical session; their disposable windows close after the run. Shared behavior changes additionally need `npm run test:prototype` and affected browser interactions. The [requirements matrix](REQUIREMENTS.md#verification-by-change-scope) defines the checks for each target.

Keep the change focused. Explain the problem, resulting behavior and verification in the pull request template. Put notable user-visible changes under Unreleased in [CHANGELOG.md](../CHANGELOG.md). Report checks you could not run and why. Do not bump the version, publish, add real datasets or connect to SSH for an ordinary contribution.

If setup or a test failure blocks you, include the command, Node/VS Code versions and a short redacted error excerpt in an issue or draft pull request. A reproducible failure is useful feedback; private paths and participant information should stay out of public reports.
