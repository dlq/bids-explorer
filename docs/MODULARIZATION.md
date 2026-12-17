# Shared-code modularization plan

Planning status: December 9, 2026. This is an engineering direction and sequencing document, not an implementation or release claim. Product priorities remain in [PLANS.md](../PLANS.md); [REQUIREMENTS.md](REQUIREMENTS.md) owns runtime, operational and verification requirements. Scoped GitHub issues own implementation acceptance criteria and progress.

## Outcome

Maintain one implementation of BIDS meaning and reusable viewer behavior, with small adapters for VS Code, ordinary browsers and authorized portal access. A grouping, metadata or coordinate correction should reach both consumers without reimplementing the rule. Practitioners should retain the same identifiers, provenance and coverage explanations while each interface uses its host's conventions.

Success is consistent behavior and simpler changes, not a shared-line percentage, identical interfaces or matching release numbers. A filesystem cache, native tree or portal permission check can remain specific to its host indefinitely. No renderer replacement, data migration or public package is authorized by this plan.

## Starting point

The extension branch already shares entity interpretation, labels, acquisition projection, logical browsing, inheritance, bounded parsers, participant relationships, viewer state/navigation and voxel-signal calculations with the component build. The field-map resolver is portable and browser-tested but has no component navigation interface yet. The new VFA/IRT1/MTR grouping is consumed by both adapters on this branch; branch implementation does not mean those changes are on main or released.

`src/core` is not uniformly browser-portable, and shared viewer code currently resides under `src/webview`. The web build stages an explicit module list. Browser type checking, the shared manifest in `module-boundaries.json`, static dependency traversal in `npm run test:boundaries`, and VSIX exclusion checks protect the current subset. The manifest also drives staging. These checks do not replace browser interaction tests or web/portal security coverage; the stronger DOM-free compiler target remains planned. See [the baseline review](SHARED_CODE_REVIEW_1.6.0.md) and [the inventory observation](../RESEARCH.md#shared-code-modularization-baseline--december-9-2026).

## Module responsibilities

| Area                 | Common responsibility                                                                                                                   | Adapter responsibility                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| BIDS interpretation  | Entities, labels, logical projections, acquisition collections, relationship resolution, participant membership and coverage semantics. | Supply source-qualified entries and snapshots; render native rows or browser elements; open the chosen source.             |
| Metadata and tables  | Lossless values, applicability, provenance, dictionaries, bounded parsing, filters and result states.                                   | Read bytes, choose sources, collect inventories, page UI, manage reloads and permitted exports.                            |
| Source contracts     | Identity/revision vocabulary, checked-scope results, pagination and capability descriptions needed by actual consumers.                 | Filesystem/archive readers, HTTP or portal authorization, range/stream support, extraction, cache storage and host errors. |
| Viewer model         | Coordinates/units, selected voxel and volume, playback, signal calculations, commands and supported-state vocabulary.                   | Obtain/decode image bytes, schedule rendering, provide renderer features, wire workbench/web messages and controls.        |
| Preview presentation | Reusable labels and view models where both interfaces need them.                                                                        | Native versus HTML layout, focus, accessibility, dialogs, original-file opening and lifecycle.                             |
| Workflow execution   | No new execution responsibility.                                                                                                        | SSH, Slurm, BIDS Apps, staging and portal jobs stay outside this modularization scope.                                     |

Keep pure viewer models separate from renderer adapters. The NiiVue navigation adapter can be reused by both browser surfaces without implying that every renderer supports NiiVue's cutaway, Lightbox or volume display. BrainBrowser is optional in the prototype. Keep its assets out of the VSIX. Follow viewer research in [dlq/brainbrowser](https://github.com/dlq/brainbrowser).

## Contracts to make explicit

Evolve the existing types rather than introducing one large replacement provider interface. Split only when a demonstrated second consumer needs the distinction.

- **Identity:** a logical path is a location in a study view, not a physical selection. Preserve dataset identity, physical source, archive member/ordinal and revision independently. Duplicate paths remain choices; display labels are never cache or selection keys.
- **Snapshots and revisions:** results identify the metadata and source revisions they used. Host/provider adapters collect and recheck these around navigation; a pure resolver cannot establish current filesystem or permission state. Permission to read a source is checked by its adapter, not inferred from a cached model result.
- **Coverage and failures:** distinguish complete absence from incomplete, unsupported, unreadable, unauthorized, stale and cancelled work. Describe the checked directory, page or inventory scope. Narrow results cannot establish whole-study coverage.
- **Capabilities:** report supported operations and limits, such as bounded text reads, member reads, byte ranges or streaming, instead of assuming every provider offers them. A browser folder provider does not gain remote archive support merely by implementing the same BIDS model.
- **Budgets and lifecycle:** callers supply cancellation and explicit work/byte bounds. Pagination and progress must retain useful completed results and reject late publication after selection/provider replacement. Keep timers, workers and task scheduling outside genuinely portable algorithms where needed.
- **Data transfer:** specify complete-buffer, range and progressive-stream behavior separately. Preserve first-frame display and partial/full-load state without requiring a second request. Do not silently lower extension capabilities to the browser prototype's current limits.
- **Persistence:** share identity and invalidation rules only when useful. Storage location, encryption/permissions, retention, leases, cleanup and logs remain host policy. A common model must not introduce browser or client-disk persistence of remote images, identifiers or metadata.
- **Public versus internal API:** shared source is not automatically a supported external library API. Declare which exports embedding applications can use; avoid accidental contracts with internal tree rows, workbench messages or test probes.

## Sequence and release relationship

These are ordering decisions. They do not expand the selected extension milestone or assign the component an extension version.

| Window                                 | Work                                                                                                                                                                                                                         | Dependency and limit                                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1.6.0 closeout                         | Integrate the tested relationship/collection changes and verify both import/build consumers. Document implemented versus pending component behavior.                                                                         | Keep release checks focused on the actual VSIX. Broad file moves, a new package and browser field-map UI do not block this release.                                                                          |
| Component navigation (unscheduled)     | Connect the existing field-map resolver to component acquisition actions, bounded provider inventories, physical-source choices and revision rechecks.                                                                       | Use authorized provider capabilities; start with the same synthetic references and ambiguity cases as the extension. No automatic external DatasetLinks fetching or whole-study scan.                        |
| Before or alongside 1.7.0 model work   | Record an explicit import/export boundary, add common runtime/import tests to hosted CI, and move already shared models in small batches when that clarifies ownership.                                                      | Preserve both adapters and package contents in each change. Keep optional renderer, portal and real SSH jobs separate from credential-free common tests.                                                     |
| 1.7.0 search and export                | Share acquisition-query predicates, result paging/coverage, selection identity and export-record semantics. Separate portable Availability facts from any host scheduling/storage code before reusing them in the component. | Do not make the web enumerate 50,000 participants to imitate a workspace index. Providers may return bounded snapshots; saved indexes and exports stay under host policy.                                    |
| Browser decoding (unscheduled)         | Define image-source/decoder and renderer capability boundaries; test reuse of progressive decoding and loading-state semantics in the browser.                                                                               | Measure memory, bytes, cancellation and browser persistence. The extension keeps its proven streaming path until an equivalent replacement is verified; no extension release depends on BrainBrowser parity. |
| 1.8.0 comparison                       | Share recorded/header parameter records, units, grouping/tolerances, missing values and comparison evidence.                                                                                                                 | Header readers and background execution remain adapters. Add only the parameters and formats supported by explicit bounded readers.                                                                          |
| 1.9.0 study review                     | Compose shared coverage, acquisition comparisons, relationship findings and explicit expectations.                                                                                                                           | Preserve cohort/snapshot scope and provenance; do not infer validation, processing success or spatial alignment.                                                                                             |
| After an actual second-consumer need   | Evaluate common EEG/channel/event view models, surface/scalar models and reusable preview controls separately.                                                                                                               | Port parsers/models with a useful example before extracting UI. Additional decoders, browser archive support and new renderers remain separately scoped features.                                            |
| After an independent distribution need | Decide whether to publish a versioned shared package or component package and define supported exports and compatibility.                                                                                                    | Require a real consumer, independent build/install tests, dependency/license review and a maintenance owner. Source sharing in one repository remains the default.                                           |

## Directory and build direction

Keep the normal VS Code entry point, source readers, native UI and extension webview clients recognizable. The first proposed naming cleanup is to give proven common code an explicit home:

```text
src/extension.ts             VS Code entry point
src/shared/bids/             browser-portable BIDS models and projections
src/shared/viewer/           portable viewer state/math and reusable renderer adapters
src/core/                    remaining extension-internal models
src/sources/                 workspace-host readers, caches and IO
src/ui/                      native VS Code views, commands and preview management
src/webview/                 extension-specific preview clients and message transport
prototype/web/              component UI, browser providers and renderer entry points
prototype/cbrain/           portal-specific integration
```

This layout is proposed, not present. Move existing common modules with their tests and both importers; do not combine moves with changed BIDS rules. Keep renderer-specific dependencies identifiable beneath the shared viewer area. Review remaining `src/core` modules individually rather than promoting the directory wholesale or adding Node polyfills to make imports pass.

Do not rename the prototype into a supported web product merely to tidy the tree. No component distribution is scheduled. Keep one lockfile and the existing package manager until independently installable artifacts justify a change; npm workspaces, a monorepo framework and bundling are not prerequisites.

Build from explicit supported entry points. The shared-module staging list now comes from `module-boundaries.json`, checked against the source dependency graph. Keep artifact checks and browser imports passing when extending it. Avoid a single barrel that pulls filesystem, portal or optional-renderer code into unrelated consumers. Moving a source must also update worker/client paths, packaging checks and relevant contributor documentation.

## Verification and transition policy

The [requirements matrix](REQUIREMENTS.md#verification-by-change-scope) remains authoritative for commands and host checks. Additional architecture work should establish:

1. Preserve the implemented common-entry allowlist and static dependency checks. Strengthen the pure-model versus renderer-adapter separation with a dedicated compiler target: compile the genuinely pure BIDS/viewer subset without Node, VS Code or DOM ambient types; separately compile the browser adapters with DOM types where needed. Current portable code still uses host-global APIs such as task scheduling and text encoding: isolate those behind narrow runtime contracts before claiming the stronger gate. Do not rewrite working algorithms solely to remove a harmless standard API. Check emitted runtime imports, not just type imports.
2. One set of semantic fixtures consumed through both adapters. Include duplicate archive members/provider objects, nested dataset boundaries, numeric label spelling, incomplete pages, revision/permission changes, cancellation, coordinates and values. Compare results by meaning and physical identity, not by identical UI markup.
3. A hosted credential-free common/provider test job alongside existing extension tests, followed by target-specific browser/renderer and portal jobs. State which jobs actually exist; compile/parity tests alone do not establish browser interaction or portal security coverage.
4. Actual artifact checks: the VSIX keeps its declared clients and excludes web/portal/BrainBrowser assets; the web artifact resolves its own module/worker/vendor URLs and excludes workspace-host code, test fixtures and credentials. Review dependency and license changes before changing artifact contents.
5. Small transition PRs with both consumer changes and evidence. Preserve extension commands/settings, registration identities, cache invalidation and persisted selections. Any necessary migration gets a separate tested design; no broad compatibility alias layer should become permanent by default.
6. Performance and persistence comparisons when IO, decoding or caching changes. Use the same fixture and distinguish listing/indexing, transfer, decoding and rendering. Keep 50,000-participant scenarios out of ordinary UI rendering and real SSH/private-data checks opt-in.

Do not replace a working host implementation merely because a new abstraction compiles. First compare source identity, values, incomplete/error states and lifecycle behavior; switch one consumer at a time with a reversible path. Remove superseded code once both consumers pass rather than maintaining divergent copies indefinitely.

## Issue preparation and ownership

Create or update scoped issues before implementation, checking for existing work first. The following are issue briefs to scope, not an additional progress tracker or authorization to create public issues:

| Work item                                          | Owner and scope                                                                                                              | Relationship                                                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Component field-map navigation                     | Component UI/provider adapters using the existing resolver; source-choice and revision behavior.                             | Unscheduled after #47 closed. Extension work in #14 is complete.                                                 |
| Shared import and CI boundaries                    | Cross-target tooling, explicit entry points, runtime dependency checks and a credential-free common/provider job.            | Follow-up to REQUIREMENTS.md; enables safe directory moves. Renderer/portal security jobs need their own scopes. |
| Shared source/result vocabulary                    | Model and provider maintainers agree on identity, capability, coverage and revision contracts using current implementations. | Establish the smallest useful contract before search/export; avoid replacing working readers wholesale.          |
| Shared module relocation                           | Mechanical moves of proven common BIDS/viewer modules and their imports, docs and package tests.                             | Depends on import/artifact gates; split from behavior changes.                                                   |
| Browser progressive image source                   | Component/viewer investigation of byte/decoder capabilities, first-frame behavior and persistence.                           | Builds on #28 and the existing remote persistence work; unrelated to choosing a replacement extension renderer.  |
| Portable acquisition search and Availability facts | Shared query/result models with separate index/provider adapters.                                                            | Part of the 1.7.0 feature scope; open concrete issues with synthetic scale examples.                             |
| Shared preview models                              | Evaluate one useful metadata/table/EEG workflow at a time before extraction.                                                 | Build on #15/#24; not a requirement to mirror every extension preview in the component.                          |
| Independent package decision                       | Explicit consumer/API/versioning/distribution proposal and recommendation.                                                   | Remains conditional; no package split is needed to finish 1.6.0–1.9.0 shared feature work.                       |

Extension changes belong to the extension worktree; component/portal changes belong to that workstream. Agree on shared contracts and merge cohesive changes through main, rather than editing the other checkout or copying a shared module into two implementations. A shared change may require coordinated adapters, but it does not authorize either target's publication.

Revisit this plan after 1.6.0 integration, when scoping 1.7.0 search, and before any independently distributed component/shared package. Keep findings in RESEARCH.md, release priorities in PLANS.md and task acceptance/progress in issues. Update this architecture document when a boundary or sequencing decision changes, not for every completed test run.
