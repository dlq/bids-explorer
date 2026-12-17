# Development guide

Start with [Your first code contribution](FIRST_CONTRIBUTION.md) for a synthetic example and focused test. Use the [code map](CODE_MAP.md) to find a feature and its tests, and [contract examples](CONTRACTS.md) for source identity, revisions, coverage and cancellation. Commands here run from the repository root.

## Project context

Read [PROJECT.md](../PROJECT.md) for scope and invariants. Before feature work, consult its issue, [PLANS.md](../PLANS.md) and relevant [research](../RESEARCH.md). Historical benchmark and milestone records are reference material, not the starting tutorial.

Display name: **BIDS Explorer**; package: `bids-explorer`; command/settings namespace: `bidsExplorer`. Dataset exploration is read-only. Keep data, caches and credentials outside Git; read ignored machine-specific test context only for an authorized test.

## Prerequisites and setup

Install the Node version in [.nvmrc](../.nvmrc) and desktop VS Code 1.96 or newer. With nvm, run `nvm install` and `nvm use`. Then:

```sh
npm ci
npm run check
```

**On Windows**, the [CI workflow](../.github/workflows/ci.yml) runs `npm run format:check` and `npm test` for the quality step. Linux and macOS enforce per-file coverage, including cache persistence paths that Windows skips. If your local coverage check is blocked, include the output and the Windows test results in your pull request.

Open the checkout in VS Code and press **F5 → Run BIDS Explorer**. The watch tasks compile host TypeScript and browser modules, then open an Extension Development Host on the synthetic study. Expand **BIDS**, open its JSON metadata and try branch refresh. Stop debugging to close that window. Source files must remain unchanged.

Install the workspace's recommended Prettier and ESLint extensions for formatting and fixes on explicit save. No Git hooks are required.

## Target requirements

Extension contributors do not need BrainBrowser, CBRAIN or a separate web server. Shared behavior changes also need affected web/provider tests and browser evidence from the same checkout. The [requirements matrix](REQUIREMENTS.md#verification-by-change-scope) defines checks for extension, shared, web and portal work; `npm run check` alone does not run provider/browser/portal tests.

Use the [web guide](../prototype/README.md) or [CBRAIN guide](../prototype/cbrain/README.md) to reproduce the existing prototypes. Follow ongoing BrainBrowser work in [dlq/brainbrowser](https://github.com/dlq/brainbrowser). Optional renderer assets and portal dependencies stay out of the extension setup and VSIX.

## Build and focused checks

| Command                    | Purpose                                                                   |
| -------------------------- | ------------------------------------------------------------------------- |
| `npm run build`            | Compile host code and webview ES modules.                                 |
| `npm run typecheck`        | Check host, webview and prototype TypeScript without emitting files.      |
| `npm run test:boundaries`  | Check shared/host/UI/component import rules.                              |
| `npm run check`            | Check formatting, types, imports, lint and per-file unit coverage.        |
| `npm run test:integration` | Run real VS Code extension-host tests; defaults to 1.96.0.                |
| `npm run test:prototype`   | Build and test shared/browser provider behavior.                          |
| `npm run package`          | Rebuild `out/`, produce the manifest-named VSIX and inspect its contents. |

For one unit suite, build first and run `node --test out/test/unit/treeDescriptions.test.js`, substituting the appropriate compiled test. Edit `src/`, never generated `out/` files. Packaging rebuilds output; do not run it while another test is using that output.

Integration tests need a graphical session and network access for the first VS Code download. They use disposable profiles and close their windows afterward. To use an existing installation, set `BIDS_EXPLORER_TEST_VSCODE_PATH` to its absolute executable path before running the command. CI uses Xvfb on Linux and tests minimum/current stable VS Code. Set `BIDS_EXPLORER_TEST_SOFTWARE_WEBGL=1` only for trusted test content on GPU-less runners; it enables software WebGL in the disposable host, not normal extension use.

## Architecture and remote development

- `src/extension.ts` owns activation, command wiring and disposal.
- `src/core/` holds dataset models, interpretation and identity. Some helpers use Node APIs; only the declared subset is browser-portable.
- `src/sources/` owns workspace-host reads, archive adapters and caches.
- `src/ui/` owns native tree/panel lifecycle; `src/webview/` owns browser controls and drawing. Webview modules emit under `out/browser/`; styles/icons are in `media/`.
- `src/test/unit/`, `src/test/integration/` and small synthetic fixtures supply the test layers. Public data are opt-in; see [test data](TEST_DATA.md).

Use lower camel case for module filenames/variables, PascalCase for types/classes and `*.test.ts` for tests. Browser entry points use names such as `metadataClient.ts`; helpers name their responsibility. Keep `bidsExplorer.<action>` IDs aligned with the manifest.

The tree provider owns loading, cached rows, parents and cancellation; `treeItems.ts` formats rows and `treeElements.ts` defines their contracts. For EEG, `recordingClient.ts` owns controls/messages and `recordingPlot.ts` draws supplied traces. See the [code map](CODE_MAP.md) for other flows.

`module-boundaries.json` declares shared modules and drives prototype staging. Static dependency tests reject forbidden cross-layer and browser-to-host imports. Type-only `.d.ts` contracts emit no runtime code. The [modularization plan](MODULARIZATION.md) proposes future moves; a `src/shared` directory has not been created.

The extension has `extensionKind: ["workspace"]`: Remote SSH runs its readers beside the data using VS Code's connection. For remote development, open a checkout through Remote SSH and use the same setup/F5 workflow there. Check **Developer: Show Running Extensions** for the execution host. End-user instructions are in the [Remote SSH walkthrough](REMOTE_SSH.md).

### VS Code integration conventions

Use native tree/command/settings contributions for navigation and webviews for images, tables and metadata. Keep visible labels, theme tokens, keyboard access and source-bound actions consistent.

Keep activation registration synchronous and discovery asynchronous/bounded. `onStartupFinished` supports declared roots; automatic descriptor recognition must stay shallow. Own subscriptions/managers through `context.subscriptions` and panels through their existing stores; cancel work on disposal and reject late results.

Use VS Code storage for private caches, restricted webview resource roots, CSP and packaged scripts. Keep unsupported Workspace Trust/virtual-workspace capabilities accurate. The image viewer uses a supported WebviewPanel and packaged NiiVue; custom-editor associations and renderer plugins are separate work. [Requirements](REQUIREMENTS.md) and [security policy](../SECURITY.md) define the full boundaries.

The host remains unbundled. The [80-launch comparison](../RESEARCH.md#extension-host-startup--november-12-2026) found only small code-load savings and mixed discovery results, so [#32](https://github.com/dlq/bids-explorer/issues/32) did not justify a bundling release. Revisit from measurements rather than assuming a regression.

### Persistent archive inventories

ZIP/tar inventories use private workspace-host storage, revision/read-access checks and atomic publication. The cache has 64 slots of up to 4 MiB each; a changed, inaccessible or incompatible source is a miss. MRI payloads use a separate extracted-image cache. See [ZIP storage and reader details](ZIP.md), [SquashFS](SQUASHFS.md) and [0.6.0 validation](MILESTONE_0.6.0.md) for limits and historical reconnect evidence.

## Formatting and linting

```sh
npm run format
npm run format:check
npm run lint
npm run lint:fix
```

Prettier owns formatting; type-aware ESLint checks correctness, including unhandled promises. Generated output, local state and imported evidence are excluded. Preserve imported benchmark evidence verbatim.

## Testing and security

Behavior changes need meaningful regression cases, `npm run check`, applicable integration checks, `npm run security` and `npm audit --audit-level=high`. Security checks require [uv and pinned Semgrep](../SECURITY.md#development-checks). Use [TESTING.md](../TESTING.md) for coverage/exclusions and [the change-scope matrix](REQUIREMENTS.md#verification-by-change-scope) for additional targets. Explain checks you could not run in the PR.

Use synthetic studies for keyboard, theme and accessibility checks. A DOM/accessibility-tree assertion does not establish spoken screen-reader usability. The [usability record](USABILITY.md) and [compatibility record](COMPATIBILITY.md) distinguish checked workflows, installed packages, remote tests and remaining limits.

## Dependency updates

Dependabot groups routine development-tool and action updates; production-library and major updates need separate review. Keep `@types/vscode` aligned with the minimum API version, Node types on the chosen build toolchain, and TypeScript within the parser's supported range. Current constraints are in [.github/dependabot.yml](../.github/dependabot.yml).

Review overrides before removing or changing them; run clean installation, checks, security, packaging and minimum/current integration for tooling changes. Require appropriate hosted CI/CodeQL results. Do not use `npm audit fix --force` as a shortcut around compatibility review. Packaging excludes unused native build bindings and web/portal assets.

## Versioning

Use [CONTRIBUTING.md](../CONTRIBUTING.md) for review expectations, [VERSIONING.md](../VERSIONING.md) for version rules and [Publishing](PUBLISHING.md) for distribution. Routine changes stay under Unreleased; a documentation push, development VSIX or web build does not authorize a release.
