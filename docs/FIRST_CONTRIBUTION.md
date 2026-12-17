# Your first code contribution

You can contribute without access to a research server, private data, BrainBrowser or CBRAIN. The ordinary extension tests use small synthetic studies. For feedback, documentation and dataset examples, start with [Contributing](../CONTRIBUTING.md); programming is optional.

## Get a working checkout

[Fork BIDS Explorer](https://github.com/dlq/bids-explorer/fork) and clone your fork with your preferred Git client. If you use the command line, replace `YOUR-USERNAME` with your GitHub username.

```sh
git clone https://github.com/YOUR-USERNAME/bids-explorer.git
cd bids-explorer
git switch -c practice/tree-labels
```

Install the Node version in [.nvmrc](../.nvmrc). With nvm, run `nvm install` and `nvm use` first. Run these commands from the repository root to check your setup before editing anything.

```sh
npm ci
npm run build
node --test out/test/unit/treeDescriptions.test.js
```

Look for zero failures in the test summary. The focused test needs only Node and the installed dependencies. For the full set of checks, see the [development guide](DEVELOPMENT.md) and [security prerequisites](../SECURITY.md#development-checks).

To see the labels in the extension, open the checkout in desktop VS Code 1.96 or newer. Press **F5**, choosing **Run BIDS Explorer**. A separate Extension Development Host opens the checked-in synthetic study. Expand **BIDS** and participant **01** to see how logical labels relate to files. Stop debugging when finished to close that window. The normal workspace is your code checkout; the development host is where you try the extension.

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

You should see the new test name and one more passing test. To see how a failure looks, change the expected label to `T1`, then run **both commands** again. Restore `T1-weighted`, rebuild and confirm the suite passes. Edit TypeScript in `src/`. The test runner reads compiled JavaScript in `out/`, so skipping the build can hide your edits.

For a real label change, include the smallest synthetic case that demonstrates the intended result and preserves exact source identity. Check ambiguous names and shared consumers as appropriate. Avoid adding the practice test unchanged just to produce a pull request: contribute a useful new case or an agreed improvement.

## Prepare a reviewable change

Remove just the practice test or commit it on your practice branch. Check `git status` for a clean working tree before switching to `main` and creating a new branch for your real task. Check the [open starter issues](https://github.com/dlq/bids-explorer/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22) and existing pull requests before choosing a task.

Run `npm run format`, then `npm run check`. On Windows, see the [platform-specific checks](DEVELOPMENT.md#prerequisites-and-setup). For behavior changes, also run `npm run test:integration`, `npm run security` and `npm audit --audit-level=high`. Integration tests download their own VS Code on first use and need a graphical session; their disposable windows close after the run. Shared behavior changes additionally need `npm run test:prototype` and affected browser interactions. The [requirements matrix](REQUIREMENTS.md#verification-by-change-scope) defines the checks for each target.

Keep the change focused. Explain the problem, resulting behavior and verification in the pull request template. Put notable user-visible changes under Unreleased in [CHANGELOG.md](../CHANGELOG.md). Report checks you could not run and why. Do not bump the version, publish, add real datasets or connect to SSH for an ordinary contribution.

Commit your changes, push the branch to your fork and [open a pull request](https://github.com/dlq/bids-explorer/compare) against `dlq/bids-explorer` on `main`. Choose **compare across forks** to select your branch. A draft is a good place to ask for early feedback.

If setup or a test failure blocks you, include the command, Node/VS Code versions and a short redacted error excerpt in an issue or draft pull request. A reproducible failure is useful feedback; private paths and participant information should stay out of public reports.
