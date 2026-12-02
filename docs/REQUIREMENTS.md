# Development and operational requirements

This document defines the boundaries between the VS Code extension, reusable code, the experimental web component and the CBRAIN integration. It distinguishes requirements from checks already automated. It does not expand the supported extension formats or make the research builds production releases.

Use the [development guide](DEVELOPMENT.md) for extension setup, [testing policy](../TESTING.md) for test detail, [security policy](../SECURITY.md) for trust boundaries and [publishing guide](PUBLISHING.md) for Marketplace releases. The [web guide](../prototype/README.md) and [CBRAIN guide](../prototype/cbrain/README.md) own their target-specific commands and deployment instructions on the research branch.

## What belongs where

| Area                               | Owns                                                                                                                                                        | Must not require                                                                                                                 |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Portable interpretation and models | BIDS entities, logical acquisition/participant projections, metadata precedence and provenance, bounded table parsing, coverage and cancellation contracts. | VS Code, Node filesystem/process APIs, DOM globals, a particular renderer, portal login or deployment secrets.                   |
| Shared browser viewer code         | Viewer commands/state, coordinate conventions, playback and voxel-signal calculation; documented renderer adapters where already shared.                    | VS Code messaging, Rails/session access or filesystem paths in the common model. DOM/rendering adapters remain browser-specific. |
| Extension host                     | VS Code activation, native tree/commands, filesystem/archive readers, host-side caches, workspace storage and Remote SSH integration.                       | A web server, CBRAIN, BrainBrowser, Playwright or a separate application SSH client for ordinary use.                            |
| Extension webviews                 | Packaged NiiVue rendering, metadata/table/EDF previews and the native Imaging view's message boundary.                                                      | Portal cookies, web deployment assets or a separately installed viewer extension for the built-in viewer.                        |
| Web component                      | Custom Element lifecycle, browser UI and file/provider adapters.                                                                                            | VS Code runtime or unrestricted access to local/remote files. A selected folder or provider is explicit.                         |
| CBRAIN integration                 | BrainPortal viewer registration, existing session/read authorization, staged collection access and bounded HTTP endpoints.                                  | A second account system, SSH credentials in the component or automatic staging/job execution.                                    |

These are dependency boundaries, not a requirement to create separate packages now. Share source directly while both targets are developed together. Extract a versioned package only when a consumer needs independent installation and an API/versioning contract is justified.

`src/core` is currently VS Code-independent, **not uniformly browser-independent**. For example, `archiveUri.ts` uses Node crypto/URL APIs and `archiveTree.ts`, `availability.ts` and `edfWindow.ts` use Node timers. Web builds must use the portable subset and explicit adapters. A module's directory name alone does not establish browser support. Shared browser modules currently include `src/webview/viewerState.ts`, `niivueNavigation.ts` and `voxelSignal.ts`; they do not make the entire extension webview portable.

## Development environments

| Work                            | Required setup                                                                                                                             | Optional or separate setup                                                                                                                                                                                                                    |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Extension and shared TypeScript | Node version from `.nvmrc`, `npm ci`, locked TypeScript/ESLint/Prettier tooling. VS Code minimum/current for extension integration checks. | `uv` and the policy-pinned Semgrep for security checks; a graphical session for extension-host tests (Xvfb on hosted Linux).                                                                                                                  |
| Web component                   | Same repository Node version and lockfile; target TypeScript build and a local static server for browser tests.                            | Existing Playwright/browser installations for browser checks. Pinned, hash-checked BrainBrowser assets only when testing that backend. No globally installed frontend toolchain is required.                                                  |
| CBRAIN overlay                  | Web build plus a compatible BrainPortal/neuro-plugin environment.                                                                          | Ruby for the standalone collection-reader tests; a disposable, pinned portal with its own Ruby/Rails, database and service requirements for full integration tests. Those dependencies belong to the portal environment, not extension setup. |

The root `package.json` and lockfile remain authoritative for repository JavaScript dependencies. `.nvmrc` pins the contributor/CI build runtime; it does not select the Node runtime embedded in VS Code or install Node on an end user's computer. Production viewer versions come from the lockfile; the optional BrainBrowser revision/hash is recorded by the web build. Keep third-party sources, browser downloads, datasets and credentials outside Git.

Do not make extension contributors install BrainBrowser or a portal to run extension checks. Do not require browser/portal users to install development Node, npm, TypeScript, VS Code or Semgrep.

## Verification by change scope

Run checks for the code actually changed and every consuming target. Common parser/model behavior must have a single semantic expectation; host integration still needs separate tests.

| Change                               | Required verification                                                                                                                                                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Documentation only                   | Format changed Markdown, verify links/commands against the current checkout, and keep implemented behavior distinct from research or intended requirements.                                                                                                     |
| Extension host or extension UI       | `npm run check`, `npm run security`, dependency audit, appropriate regression tests and VS Code integration checks. Packaging checks when assets, dependencies or build boundaries change.                                                                      |
| Portable core or shared viewer model | Extension checks above plus `npm run test:prototype` and affected browser interactions on the research branch. Use the same known-value fixtures across consumers; test source identity, ambiguity, bounds, cancellation and late-result rejection as relevant. |
| Web UI/provider/renderer             | Web type/lint and provider tests, plus browser interaction and accessibility checks for the affected flow. Re-run extension checks if shared modules change. Exercise optional BrainBrowser only when relevant, with its pinned assets present.                 |
| Portal endpoints/cache/registration  | Collection-reader tests and a disposable-portal smoke: signed-out, authorized and unauthorized users; staged/unavailable data; revision changes; bounded reads; cancellation and stale responses. Also run web/shared checks for those changes.                 |
| Release/distribution                 | Tests of the actual built artifact in its target host, upgrade/recovery and relevant security/usability evidence. Extension release checks remain in VERSIONING.md; web/portal artifacts need their own explicit release process.                               |

Preserve the extension's per-file coverage gate. New portable code needs meaningful unit cases; browser screenshots and smoke tests do not substitute for parser/cancellation/security regressions. Timing observations on one small fixture are evidence, not performance guarantees for large studies.

**Current automation:** root `npm run check` includes formatting, linting, type checking (including the prototype on the research branch) and extension unit coverage. It does **not** run the prototype provider tests or browser/portal smoke tests. `npm run security` currently scans `src` and its rule fixtures; it does **not** establish security coverage of `prototype/web` or the Ruby overlay. Existing hosted CI verifies the extension, its package and minimum/current VS Code. Do not describe web/portal checks as required hosted gates until their jobs are added.

When introducing shared behavior, record both consumers' evidence in the PR. Keep new gates focused: portable tests without optional renderer assets, target-specific renderer jobs and opt-in portal/real SSH jobs. Extending static analysis to prototype and Ruby code is follow-up work for the web track, not an existing guarantee.

## Runtime and deployment

| Target                          | User/operator needs                                                                                                                                                                                                 | Data access and limits                                                                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Installed extension, local      | Supported VS Code and the installed VSIX/Marketplace extension. Built-in NiiVue needs a working WebGL2 context.                                                                                                     | Readers run in the workspace extension host. Supported archive/compression variants and resource limits are documented in the user/reference guides. No browser hosting service is needed.                                                                 |
| Installed extension, Remote SSH | VS Code Remote SSH and an authorized server login, including site MFA. Compatible remote VS Code server/extension host.                                                                                             | Reuse VS Code's connection. Dataset reads/indexes/archive caches run beside the data; image and displayed metadata bytes still reach the client. See the Remote SSH guide for persistence boundaries.                                                      |
| Standalone embedding            | Host-served static assets with intact module/iframe paths, a tested browser/graphics environment and an explicit provider. Current prototype uses a same-origin page/viewer/asset arrangement; NiiVue needs WebGL2. | Local selection grants specific files; HTTP/provider access needs its own authorization and cross-origin policy. Current web images use bounded complete buffers with 64 MiB encoded and decoded limits, not the extension's progressive-loading contract. |
| BrainPortal Explore             | Existing portal/neuro-plugin deployment, overlay/assets installed and a user allowed to read the BidsDataset.                                                                                                       | Browse an already staged ordinary collection through same-origin session-authorized endpoints. Existing portal sync handles staging. The overlay does not establish archive access or direct SSH support.                                                  |

Do not lower extension limits or drop progressive/archived viewing merely to match a prototype. Conversely, a format or capability working in the extension is not automatically supported on the web. Record target-specific limits and tested browser/host versions. Chromium or Playwright WebKit results alone do not establish stock Safari, Firefox, assistive technology or “any browser” support.

Operators own host TLS, session and permission configuration, cross-origin/content-security policy, storage policy and deployment rollback. The web component must not put credentials in element attributes, URLs, diagnostics or distributable assets. Deployments must document worker/module URLs and any special browser policies they actually require; do not require weaker browser security settings as ordinary setup.

## Common operational invariants

- **Read-only sources:** no implicit metadata rewriting, validation/fixes, archive repacking, dataset staging or pipeline execution. Explicit exports use user-selected destinations outside source datasets.
- **Explainable identity:** preserve physical source/member identity and revision separately from logical BIDS paths and display labels. Duplicate logical paths retain source choices. Raw/derivative membership and spatial alignment require evidence or explicit links.
- **Bounded work:** keep indexing/parsing off the UI path; bound bytes, rows, concurrency and caches at the responsible reader. Report progress and incomplete coverage. Cancellation/provider replacement/disposal must reject stale publication; no late scan may replace the selected scan.
- **Data handling:** transferring bytes for display is distinct from storing them. Inventory/index caches can contain sensitive identifiers even without image payloads. Record storage location, contents, lifetime, permissions and cleanup per host. Review diagnostics, failed reads and exports for sensitive paths/metadata. No blanket privacy claim follows from `no-store` responses or one marker scan.
- **Recovery:** distinguish absent, unchecked, unsupported, unauthorized, stale and temporarily unavailable data. Keep useful completed snapshots where safe; explain when reauthorization, refresh, staging or cache rebuild is required.
- **Evidence:** use synthetic/public fixtures by default. Real SSH/private data and portal deployments remain explicitly authorized. Record commit, artifact, environment, format limits and the outcome rather than relying on a chat or temporary directory alone.

## Artifacts, licenses and releases

The VSIX includes only extension runtime assets. `prototype/**` and its generated browser output are excluded; optional BrainBrowser/portal assets must remain outside that artifact. Test the final package boundary whenever build/dependency changes could cross it.

Static web and portal overlay artifacts have their own asset, provider and installation contracts. Their proposed independent versions/ZIPs do not follow automatically from the extension version. A documentation push, web experiment or shared-code merge does not authorize a Marketplace release; tags/publication remain explicit actions.

The extension's first-party code is MIT. Optional BrainBrowser assets retain their upstream AGPL terms; a directory/iframe boundary is not a licensing conclusion. Review each artifact's dependency notices and distribution obligations before publishing. No renderer change or web packaging decision should silently change the extension's license or dependencies.

## Work still to schedule

The web chat/issue #47 owns embedding, hosting, CBRAIN and BrainBrowser implementation. Extension work owns VS Code behavior and releases; shared changes require cross-target review. In the current research checkout, the next requirements work is:

1. Enforce the portable import boundary with a browser build that cannot rely on Node ambient types or polyfills; keep Node-specific core helpers behind host adapters.
2. Add explicit prototype/provider and renderer CI jobs and security coverage for web/portal code before treating those targets as release-ready.
3. Make portal setup/teardown and permission/staging tests reproducible with pinned revisions and synthetic data.
4. Define independent web artifact versions, installation/upgrade/rollback checks and license contents before public distribution.

These are intended gates and ownership decisions, not claims that the jobs or a separate shared package already exist. Keep implementation acceptance criteria in scoped GitHub issues and version priorities in PLANS.md.
