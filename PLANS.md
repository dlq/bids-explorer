# BIDS Explorer roadmap

Updated December 9, 2026. This document records direction, priorities and scope boundaries. GitHub issues carry individual work items; a roadmap entry or open issue is not a promise of a release or authorization to change datasets.

## Purpose and supported core

Help neuroimaging practitioners explore studies through a readable logical BIDS tree, source-backed metadata, participant coverage and image viewing. Support ordinary directories and documented ZIP, tar/tarball and SquashFS variants, locally and through VS Code Remote SSH. Preserve access to the physical files and original identifiers.

The supported core is established through 1.0; the manifest is 1.6.0 for candidate testing; the published release remains 1.5.0. Implemented behavior and limitations belong in the [user guide](docs/USER_GUIDE.md), [explorer reference](docs/EXPLORER_REFERENCE.md) and [compatibility matrix](docs/COMPATIBILITY.md). [PROJECT.md](PROJECT.md) gives project context; [RESEARCH.md](RESEARCH.md) records exploration, alternatives and evidence.

## How we maintain the plan

- **PLANS.md:** product direction, broad release themes, priorities, architectural boundaries and links to scoped work.
- **GitHub issues:** a specific problem or investigation, acceptance criteria/deliverables, dependencies, examples, discussion and progress. Design/research issues finish with a recorded recommendation; implementation gets its own scope when needed.
- **RESEARCH.md:** findings, measurements, alternatives and decisions that inform the plan and issues.
- **CHANGELOG.md and milestone records:** shipped changes and historical validation. Keep current behavior in user/reference docs.

Update this plan when direction or release scope changes. Update the issue while doing the work; do not maintain a second copy of its acceptance checklist here. Create a concrete issue before starting a feature, and link the implementation PR and resulting documentation back to it.

## Design principles

- **Read-only exploration:** browsing must not validate/fix, rename, restructure, rewrite metadata or repack sources. Future validation and edit workflows need explicit entry points and separate designs.
- **A logical study view:** organize recognizable BIDS elements for a neuroimaging audience. Keep administrative/unrecognized entries accessible in the native File Explorer; omission is not a validation finding.
- **Explainable identity and relationships:** keep physical host/container/member identity separate from logical paths and display labels. Preserve provenance, original values, revisions and duplicate-source choices. Shared participant labels or archive filenames alone cannot establish dataset membership, image alignment or an external join.
- **Coverage is part of the result:** distinguish present, absent within checked scope, unindexed, unsupported and failed data. Do not invent missing sessions or silently resolve ambiguous metadata.
- **Responsive, bounded work:** keep recursive indexing, archive merging, parsing and summaries off the UI path. Support cancellation, useful partial results, targeted refresh and safe cache/resource lifetime across windows.
- **One access model:** run IO beside the data through the workspace extension host. Maintain loose/archive and local/SSH behavior together, including cross-source inheritance and archives at any logical depth. Use documented viewer APIs, not private webview internals.
- **Evidence before broader promises:** maintain meaningful tests, coverage, security and usability checks. Keep real SSH/private-data experiments opt-in and data, caches and credentials outside Git. See [TESTING.md](TESTING.md) and [SECURITY.md](SECURITY.md).

## Release direction and priorities

1.6.0 is the current extension release. It adds recorded field-map navigation and VFA/IRT1/MTR collections; see the [release record](docs/MILESTONE_1.6.0.md). Shared component work remains on its independent track. 1.7.0 is the next tentative feature target. The sequence from 1.7.0 onward is provisional and has no calendar dates. Research targets mark when to make a decision. An implementation release depends on the result of that work.

| Release     | Outcome                                             | Associated work                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1.7.0`     | Find acquisitions across participants and sessions. | Add BIDS entity and effective metadata filters, paged results and navigation to matching scans. Share query semantics and coverage rules; keep host indexes and provider IO separate. Add source-aware selection/inventory export once coverage is explicit. Evaluate [bounded scan summaries (#25)](https://github.com/dlq/bids-explorer/issues/25) against the same metadata needs. |
| `1.8.0`     | Compare acquisition parameters.                     | Build on scan search to compare recorded parameters across selected scans, with explicit grouping/tolerances, missing values and source evidence. Share the comparison model across consumers. Large event tables, existing QC reports and confound plots are separate follow-ups, not required release scope.                                                                        |
| `1.9.0`     | Review whole-study consistency.                     | Combine Availability coverage, field-map links and acquisition comparisons for a selected cohort and explicit expectations. Depends on these study models, not on web deployment, QC-report viewing or additional renderers.                                                                                                                                                          |
| `1.10.0`    | Check BIDS conformance on demand.                   | Provisional read-only validation target, subject to [validation design (#16)](https://github.com/dlq/bids-explorer/issues/16) settling validator integration, archive/provider coverage and navigation from findings. Ordinary browsing stays independent of validation.                                                                                                              |
| Later `1.x` | Follow through on evidence from design work.        | Consider a [rename/restructure preview (#29)](https://github.com/dlq/bids-explorer/issues/29) after validation. Consider [clinical table joins (#30)](https://github.com/dlq/bids-explorer/issues/30) after cohort filtering and large-table handling are established.                                                                                                                |
| `2.0.0`     | A justified breaking change only.                   | Changes to documented commands/settings, registrations, persisted identities or workflows require migration guidance.                                                                                                                                                                                                                                                                 |

### Research alongside release work

| Review point                | Decision                                                                                                                                                                                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Carry forward into 1.6.0    | Use [large-4D profiling (#28)](https://github.com/dlq/bids-explorer/issues/28) to inform playback and plot limits. Reproduce [unexpected SSH-loss recovery (#27)](https://github.com/dlq/bids-explorer/issues/27) when the host is available and schedule any fix independently.                                 |
| During 1.5.0–1.6.0          | Use the recording preview investigation to decide which EEG/MEG formats and archive/SSH workflows are practical. Review additional [SquashFS compression (#26)](https://github.com/dlq/bids-explorer/issues/26) against actual source needs and continue reviewing what remote data is retained.                 |
| After the 1.4.0 viewer work | Evaluate [NiiVue plugins (#20)](https://github.com/dlq/bids-explorer/issues/20) and [derivative overlays (#21)](https://github.com/dlq/bids-explorer/issues/21) independently. Bring forward an implementation target once there is a practitioner workflow and evidence for supported APIs and resource limits. |
| After whole-study review    | Revisit workflow awareness against actual Availability use. Start with a Nipoppy status-table example and a CBRAIN portal link. Use those findings to judge the value of Slurm status and BIDS Apps terminal guidance.                                                                                           |

Keep the current host build. In 80 local launches, bundling saved 4.5–6.7 ms in median code load across scenarios, with mixed effects on time to workspace discovery. See the [startup benchmark](RESEARCH.md#extension-host-startup--november-12-2026) and [issue #32](https://github.com/dlq/bids-explorer/issues/32). The [Remote SSH audit and follow-up](RESEARCH.md#remote-ssh-data-persistence-audit--november-12-2026) found local image copies in 1.0.4 and verified the streaming fix for loose and archived images before 1.1.0. Keep each feature release focused, with synthetic loose/ZIP/tar/SquashFS coverage, an authorized SSH smoke, user documentation and a short practitioner walkthrough. Readiness checks and individual acceptance criteria remain in TESTING.md, VERSIONING.md and the linked issues rather than a duplicated roadmap checklist.

Correctness, data handling and usability defects take priority over optional capabilities. The release table gives the selected scope. Applying dataset edits, offline browsing, nested archives, and app or job execution remain unscheduled. See the [comparison findings](RESEARCH.md#viewer-and-bids-tool-comparison--november-8-2026) for the rationale behind the viewer work. Follow [VERSIONING.md](VERSIONING.md) when preparing each release.

## Extension and shared-code delivery

The extension and web component follow independent release tracks. The [development and operational requirements](docs/REQUIREMENTS.md) define their shared contracts and distinct runtimes, tests, limits and artifacts. Browser hosting, the CBRAIN pilot and BrainBrowser modernization belong to the web track below; they do not gate extension feature releases. The extension retains native VS Code navigation, its packaged NiiVue renderer and its existing progressive local/archive/Remote SSH workflows.

### Shared-code checkpoint before 1.6.0

**Status — December 9, 2026:** the [baseline review](docs/SHARED_CODE_REVIEW_1.6.0.md) records integrated main `aa41e3a` against published 1.5.0. Shared projections, metadata inventories and viewer models are integrated; static import/type and VSIX boundaries are checked. Existing multi-echo grouping and timing summaries are not new #22/#25 features.

Version 1.6.0 ships two shared-model features with native extension navigation:

- **Field-map navigation (#14):** recorded IntendedFor/B0 links, bounded host inventories, physical source choices and revision rechecks. The [synthetic Rorqual check](docs/evidence/fieldmap-remote/REPORT.md) passed 16 packaged-runtime cases. See [resolver scope](RESEARCH.md#recorded-field-map-relationships-resolver-scope--december-9-2026).
- **Additional collections (#22):** VFA flip indices, IRT1 inversion indices with parts separate, and MTR off/on states. The local demo was accepted and the [Rorqual collection check](docs/evidence/collections-remote/REPORT.md) passed 25 tree/metadata/image cases. Multi-axis MTS/MPM/MP2RAGE grouping remains deferred. See [collection scope](RESEARCH.md#first-additional-acquisition-collections--december-9-2026).

The [1.6.0 release record](docs/MILESTONE_1.6.0.md) records the installed-package minimum/current VS Code, usability and authorized SSH checks. Shared contract changes need both consumers' evidence; keep host IO, VS Code and portal responsibilities in their adapters. Independent web deployment and a separately published shared package are not extension release prerequisites.

### How the release themes benefit both targets

| Theme                                               | Shared behavior                                                                                   | Target-specific work                                                                                |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Relationships and acquisition collections (1.6.0)   | Resolve recorded targets, group appropriate acquisitions and preserve ambiguity/provenance.       | Native VS Code reveal/open actions; browser selection and authorized provider navigation.           |
| Acquisition search and export (1.7.0)               | Query/filter semantics, paged result model, source choices and coverage-qualified export records. | Workspace-host indexing/storage and export dialogs; web provider queries and permitted downloads.   |
| Parameter comparison and study review (1.8.0–1.9.0) | Grouping/tolerance rules, recorded values/units, expectations and evidence-backed findings.       | Native panels versus web presentation, data access and bounded background execution.                |
| Explicit validation (provisional 1.10.0)            | Finding identity, provenance and navigation contracts where useful.                               | Validator execution location, authorized inputs, archive/provider support and host resource limits. |

A shared model does not require identical UI, cache policy, loading limit or feature availability. Web streaming can reuse proven extension pieces after its own provider checks; browser complete-buffer limits do not replace extension progressive viewing. BrainBrowser renderer experiments do not imply an extension renderer switch. Independent releases may expose the same shared capability at different times.

### Modularization delivery

The [modularization plan](docs/MODULARIZATION.md) defines the proposed module responsibilities, source/result contracts, directory direction, verification and issue briefs. Share BIDS meaning and useful viewer behavior; retain native/browser presentation, data access, authorization and persistence in their adapters. Reducing duplicate behavior matters more than maximizing a shared-code percentage.

- **Build on 1.6.0 without a structural rewrite.** Retain independent artifact/release checks. Broad file moves or a separately published package are not prerequisites.
- **Next common/component work:** scope component field-map navigation using the existing resolver; explicit import/export and hosted common/provider test gates; and the smallest source identity/capability/coverage/revision contracts needed by both consumers. Coordinate these through main before relocating proven shared modules.
- **1.7.0–1.9.0:** build search/export, comparison and study-review semantics once, with host-specific indexes and interfaces. Investigate shared progressive decoding in parallel, with browser memory/persistence evidence before changing its loading contract. EEG/surface/preview sharing and an independent package remain conditional on demonstrated consumers.

These are architectural priorities, not added extension release blockers or a schedule for component publication. Create scoped issues from the [issue briefs](docs/MODULARIZATION.md#issue-preparation-and-ownership) before implementation; acceptance and progress belong in those issues. Keep the separate web/portal roadmap and ownership below.

### Contributor approachability

Treat a contributor's ability to find, understand and safely change a feature as an engineering requirement. The [first-contribution walkthrough](docs/FIRST_CONTRIBUTION.md), [task-oriented code map](docs/CODE_MAP.md) and [contract examples](docs/CONTRACTS.md) provide the initial path. Native tree presentation and EEG canvas drawing are separated from loading/lifecycle and message state on this branch. These changes are maintenance preparation alongside 1.6.0, not a new release or a broad directory rewrite.

- Keep the first path short: synthetic data, a focused test and an explicit way to verify a change. Historical research and operational evidence should be searchable references rather than the opening tutorial.
- Maintain the code map and worked contracts as shared features land in 1.7.0–1.9.0. Include physical identity, checked scope, revision guards, cancellation and result ownership in new public contracts.
- Continue splitting dense tree/viewer controllers when a coherent responsibility has its own inputs and tests. Prioritize the remaining NIfTI control/rendering and EEG event/channel UI seams during work on those features; avoid arbitrary line-count targets or moving state into many mutually dependent helpers.
- Seek a first-time contributor's setup/small-change feedback and use it to simplify the development reference. Scope concrete follow-ups in GitHub issues, with a reproducible contributor task and completion criteria; do not duplicate issue checklists here.

Starter contributions are tracked in [#55 (T1 map label)](https://github.com/dlq/bids-explorer/issues/55), [#56 (extension/web bug-report context)](https://github.com/dlq/bids-explorer/issues/56) and [#57 (NiiVue-only browser setup)](https://github.com/dlq/bids-explorer/issues/57). Their acceptance criteria and progress belong in those issues; none has an assigned release. [CONTRIBUTING.md](CONTRIBUTING.md), [SUPPORT.md](SUPPORT.md) and the [code of conduct](CODE_OF_CONDUCT.md) define the entry and participation routes. The [Start here issue](https://github.com/dlq/bids-explorer/issues/54) welcomes both extension and browser feedback; keep Discussions off for now.

### Follow-ups without an assigned release

Large event-table paging under [#15](https://github.com/dlq/bids-explorer/issues/15), access to existing QC reports and motion/confound plots remain useful follow-ups to scope separately. They do not hold up parameter comparison or whole-study review. Surface viewing, additional EEG/MEG formats, NiiVue plugins, derivative overlays and read-only external workflow awareness retain their existing investigations and no implementation release assignment. Choose a target from a concrete practitioner example and measured source/format needs.

## Parallel research track: embeddable web explorer and BrainBrowser

Explore a reusable web component that brings the logical BIDS explorer, source-backed metadata and viewing workflows to ordinary web pages, independent of VS Code. Aim for embedding in static sites, research portals and other applications, with broad browser compatibility. Track the scoped investigation in [#47](https://github.com/dlq/bids-explorer/issues/47). This is a separate experimental track with no assigned extension release; it may lead to a reusable package and contributions to BrainBrowser itself. The [initial research brief](RESEARCH.md#embeddable-web-explorer-and-brainbrowser--november-26-2026) records the questions and evidence boundaries.

- **Portable explorer:** investigate standards-based Custom Elements, a small documented embedding API, events for selection and source choices, styling isolation, multiple instances, accessibility and clean teardown. Separate reusable BIDS interpretation, metadata, tables and source contracts from VS Code UI, storage and transport adapters. Start with a standalone page and an embedded example in an unrelated host page.
- **Browser access and hosting:** test user-selected files/directories and archives, HTTP sources with and without range support, and an optional authenticated service beside remote data. Preserve provenance, bounded reads, cancellation and explicit coverage. Establish fallbacks for browser-specific filesystem APIs. Ordinary browsers do not inherit VS Code Remote SSH; decide how an authorized gateway would work before promising SSH or large remote SquashFS access. Measure transfer and browser memory, and examine browser/network caches and persistence with synthetic markers. Keep embedding credentials out of markup and URLs.
- **Use BrainBrowser fully:** evaluate its volume and surface viewers, loaders, extension points and coordination capabilities using pinned source revisions and small public/synthetic examples. Compare against the shipped NiiVue workflow: NIfTI/gzip correctness, coordinate transforms and orientation, values and display controls, three planes plus 3D, crosshair cutaway, lightbox, screenshots, progressive first-frame loading, 4D playback and crosshair-linked voxel signal plots. Include surface geometry, scalar data, picking and volume/surface coordination where supported. Mark each capability as existing, achievable through public integration, requiring upstream work, or unresolved; do not assume feature parity.
- **Compatibility and usability:** exercise Chrome/Edge, Firefox and Safari, including keyboard/screen-reader use, resizing, touch and constrained devices. Record tested versions and graphics/API limits; “any browser” is the portability goal, with supported environments and fallbacks established by evidence.
- **BrainBrowser modernization:** audit dependencies, build/package delivery, module and worker boundaries, renderer APIs, resource disposal, type declarations, tests, browser CI and documentation. Prioritize measured blockers to useful workflows. Review licenses and distribution obligations before packaging; assess upstream contributions versus a maintained fork with explicit ownership and maintenance costs. No upstream changes or replacement of the extension's current viewer are implied by this investigation.

The [initial source comparison](docs/evidence/brainbrowser/REPORT.md) identifies existing volume/surface APIs and gaps in progressive loading, 3D volume rendering and component lifecycle. A small isolated embedding now passes Chromium checks for slices, coordinates, playback and a voxel plot on known-value synthetic data. Broader browser, transformed-image, streaming and resource behavior remain unverified. Continue toward a reproducible embedding demonstration, a capability and browser matrix, reproducible correctness/performance/persistence results and a recommendation: feasibility, reusable boundaries, BrainBrowser improvements and proposed follow-up issues. Keep the extension release roadmap independent; decide later whether the component can also serve its webviews.

### Next implementation milestones

Main now includes a [standalone demo and embedding API](prototype/README.md) and a [CBRAIN Explore overlay](prototype/cbrain/README.md). Both targets share dataset browsing, metadata, participant/derivative projection and viewer controls. The standalone test covers Chromium and Playwright WebKit. The loopback BrainPortal test exercised session authorization, staged collection access, inherited metadata and both renderers on the shared synthetic dataset. Image reads currently buffer up to 64 MiB of encoded and decoded data.

| Order    | Deliverable                                                                                                                                                                                                                                              | Acceptance                                                                                                                                                                                                                                                                                                                                                                               |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | **A reproducible CBRAIN pilot.** Add one command to start and verify an isolated portal with pinned CBRAIN and neuro-plugin revisions. Add startup and failure states for staged data, with a refresh path back into the existing portal workflow.       | A regular user who owns or can read the fixture opens Explore. A signed-out user and a regular user without access receive no dataset data. Exercise unstaged-to-ready, stale revision, oversized member, and switching between scans during a read. Preserve the existing CBRAIN viewer menu.                                                                                           |
| 2        | **A portable embedding contract.** Publish TypeScript declarations in the web build and document configuration, selection events, styling, provider replacement and disposal. Add a plain host-page fixture that mounts directly with a custom provider. | Two instances render independently. Removing an instance or replacing a provider cancels its outstanding work. The host can move from one dataset to another without carrying forward old selection, metadata or derivative links. Test keyboard navigation, narrow layout, and stock Safari and Chromium. Record Firefox and screen-reader results before expanding support claims.     |
| 3        | **Progressive imaging through the provider.** Add an optional abortable byte-stream capability. Pilot it with the staged CBRAIN provider and NiiVue, reusing the extension’s first-frame loader where practical.                                         | Under a throttled connection, a 4D scan displays its first frame before the full transfer ends. Later frames become selectable as supported, cancellation stops the request, and a late result cannot replace a newer scan. Record first-frame time, total bytes and peak memory on the same fixture. Keep bounded complete-buffer loading available through the existing read contract. |
| Parallel | **BrainBrowser octant cutaway.** Use the existing NiiVue cutaway as the reference. Prototype a BrainBrowser-native volume renderer behind the renderer adapter after upstream ownership and contribution arrangements are clear.                         | A known-value asymmetric phantom verifies the visible octant, synchronized crosshair and correct voxel values. Extend checks to reflected, permuted and oblique affines before describing the feature as equivalent. Characterize browser support and renderer cleanup.                                                                                                                  |

Start with three pilot changes in order: automate portal setup and teardown, add the permission and staging cases, then have a researcher navigate from a participant to inherited metadata and a scan in the portal. Use that walkthrough to choose the first UI correction. Keep archive access and separately linked CBRAIN datasets for follow-up after the staged-directory pilot. Keep these milestones independent of extension releases.

### Imaging sidebar parity

After the CBRAIN pilot and typed embedding contract, run this alongside progressive imaging and extension relationship work as capacity allows. Add a toggleable **Image controls** sidebar to the component. Use the [extension imaging workflow](docs/EVERYDAY_WORKFLOWS.md#inspect-images-and-diffusion-gradients) as the reference. The panel follows the selected scan and shows its acquisition metadata and header information. Group display options, voxel position and value, and 4D playback and signal controls as in the extension. Keep the panel usable in narrow embeds and accessible from the keyboard.

- **NiiVue first.** Reuse shared viewer state and commands where possible. Bring over the extension's display controls, including slice layouts and orientation, Lightbox, 3D full volume and crosshair cutaway, and PNG screenshots. Keep existing coordinate entry, voxel values, frame selection, playback, and the signal plot synchronized with the viewer.
- **BrainBrowser capabilities.** Expose controls supported by its adapter and document unavailable options. Keep octant cutaway on the parallel BrainBrowser milestone above, with the same known-value and orientation checks before claiming parity.
- **Acceptance.** Use the same synthetic scans in the extension, standalone component, and CBRAIN Explore. Verify that the sidebar tracks scan changes, display controls affect the active renderer, coordinate and frame changes stay synchronized, and screenshots match the displayed view. Exercise keyboard access and narrow layouts in Chromium and WebKit. Record parity by renderer.

### Coordinate shared work with the extension

Use the [shared-code checkpoint](#shared-code-checkpoint-before-160) as the starting point for the component too. Record which browser imports are shared, which need a host adapter, and which are still provisional. Run a browser build without Node ambient types or polyfills and verify the shared fixtures in both targets. Keep the pure checks runnable with no BrainBrowser assets, portal credentials or live services. Add web-specific CI for the standalone build and provider tests. Keep authenticated portal and private SSH runs opt-in, and add security checks for the web and Rails code as the pilot moves toward distribution.

The **CBRAIN pilot and typed embedding contract remain the first web deliverables**. They can proceed alongside the checkpoint. After that, carry extension features into the component in this order:

1. **Field-map links and acquisition groups.** Adopt the shared 1.6.0 relationship rules when verified. Test the same explicit, ambiguous and unavailable targets in both hosts. The component reveals or opens the exact authorized provider resource and shows unresolved coverage in its own UI.
2. **Acquisition search and export.** Follow the 1.7.0 query and result contracts. Pilot a paged provider query against one authorized dataset. Verify cancellation, source-qualified results, and explicit incomplete coverage before exposing export. Measure a representative study without indexing it in the browser.
3. **Parameter comparison and study review.** Reuse the comparison and evidence models as the extension work defines them. Exercise a small cohort and preserve missing values and source evidence. Evaluate explicit validation only after the shared finding and navigation contracts are settled.

Progressive browser imaging remains a web transport milestone. BrainBrowser octant rendering remains a parallel experiment. The first web ZIPs require the pilot and embedding checks above. Imaging sidebar parity and BrainBrowser octant rendering are follow-up features. Extension version numbers identify shared feature work and do not set web artifact versions or publication dates.

### Web component distribution

Build two versioned ZIPs from the same web build after the CBRAIN pilot and embedding contract checks pass.

- **Static web component.** Include the Custom Element module, TypeScript declarations, styles, viewer pages and assets, and a minimal plain-HTML embedding example. Document how to preserve the asset layout, serve it on the host origin and supply a dataset provider.
- **BrainPortal overlay.** Include the same web build plus the Explore viewer registration, authenticated Rails endpoints and installation instructions. Document the supported BrainPortal versions and how to verify the installation with the shared fixture.

Test the unpacked ZIP in a plain host page and install the overlay ZIP in a disposable BrainPortal. Record the version, commit, included viewers and their license materials. Review BrainBrowser redistribution terms before including it in a public ZIP. Version and publish the web artifacts through an explicit workflow independent of the VS Code extension release and Marketplace workflow. Revisit npm distribution once a host needs package-manager installation.

## Maintenance and evidence to carry forward

- **Security maintenance:** triage new CodeQL and Dependabot findings before release; separate runtime exposure from development-tool findings. Publish compatible runtime security/correctness fixes promptly after verification instead of waiting for a feature milestone. Review the temporary dependency overrides on future tooling updates, removing each once upstream supports the patched dependency range; keep clean-install, failure-reporting and packaging checks.
- **Upgrade and recovery:** include upgrade checks from the currently published version when changing shared caches or persisted state. Preserve registrations, placements and source choices, and explain any required window reload or cache rebuild. Prioritize authorized unexpected SSH-loss testing ([#27](https://github.com/dlq/bids-explorer/issues/27)) when reliable access permits; ship reproduced compatible fixes in the next appropriate patch without holding unrelated work for an unbounded investigation.
- **Measured performance:** extend the [local startup baseline](RESEARCH.md#extension-host-startup--november-12-2026) with cache reuse, first tree response, participant filtering and first-frame/full-image loading. Use representative supported sources and separate local/SSH, transfer/decoding and memory costs. Choose regression budgets after measurement; do not promise arbitrary timings or benchmark every large dataset on each patch. Extend image memory/GPU measurements under [#28](https://github.com/dlq/bids-explorer/issues/28).
- **Practitioner acceptance:** for each feature milestone, select a short real workflow (for example, locate a recorded scan or find a participant with both sessions and preprocessing), confirm source/coverage explanations and keyboard usability, and update getting-started/reference documentation. Keep broad feature ideas out of maintenance patches.

Schedule compatible fixes in the next appropriate patch once verified. Keep concrete tasks, acceptance criteria, and test evidence in their issues. Create implementation issues as each target is scoped.

## Beginner workflow documentation

The [Quickstart](docs/QUICKSTART.md), shipped in 1.1.0, includes an annotated workspace screenshot, a glossary, recovery pointers and a scan-row navigation example. Keep these instructions aligned with the current release.

Match screenshots and visible labels to the documented release. The sidebar is titled Imaging starting in 1.0.4. Distinguish upcoming main-branch instructions from the installed release and update screenshots and links during release closeout.

The [Everyday workflows guide](docs/EVERYDAY_WORKFLOWS.md) covers participant lookup and availability, inherited scan metadata, archives, linked derivatives, image inspection and diffusion gradients.

Give each example one concrete task and an expected result. Once a signal preview is available, consider a small recording with events for a walkthrough on finding a channel and an event.

Use small public or synthetic examples, expected results and brief help when a study looks different, especially Missing versus Not checked and ambiguous metadata/source choices. Link the three guides from a concise Getting started list in the README and Marketplace description. Use the existing GitHub Markdown pages and keep the detailed reference separate. Scope the documentation work in an issue when each release starts.

## Metadata and study relationships

Make recorded relationships useful for navigation while keeping interpretation distinct from validation. Extend the logical view using BIDS semantics, inheritance and explicit references; keep ambiguous and incomplete relationships visible.

- [Field-map target navigation (#14)](https://github.com/dlq/bids-explorer/issues/14).
- [Additional acquisition collections, such as flip/inversion/MT variants (#22)](https://github.com/dlq/bids-explorer/issues/22).
- [Navigation from recorded scans-table filenames (#23)](https://github.com/dlq/bids-explorer/issues/23).
- [Event and recording preview design (#24)](https://github.com/dlq/bids-explorer/issues/24).
- [Bounded scan summaries for tree descriptions (#25)](https://github.com/dlq/bids-explorer/issues/25).

- **Jump to the source of a finding.** Recorded scan navigation shipped in 1.1.0. For inherited values, extend the pattern later to the source file and field or row where available. Preserve source choices for ambiguous matches. Reuse this navigation in the future explicit validation workflow.
- **EDF/continuous EDF+ preview (shipped in 1.5.0).** The bounded waveform, channel metadata and BIDS event workflow implements the first slice of recording preview design (#24). Keep discontinuous EDF+D and unknown-duration files in the technical-summary fallback. Synthetic loose/archive SSH checks, final-candidate compatibility and user-assisted physiological EEG/VoiceOver checks passed. MEG and other EEG formats need separate future scope; 1.5.0 does not promise those decoders.

The [first recording-preview design](RESEARCH.md#recording-previews-first-scope--november-24-2026) selects EDF/continuous EDF+ EEG as the initial binary format. Public artificial-signal headers have been checked; 1.5.0 includes a technical-header summary and checked prefix readers for loose files and supported archives. Supported recordings open directly to a compact waveform editor with logical recording labels and channel selection above the plots. Bounded waveform windows now work for ordinary EDF and continuous EDF+ with a known duration, including supported archive prefixes. The waveform editor now resolves applicable channels/events tables across the logical ancestors, preserves physical source choices, shows recorded channel status and header differences, and offers a bounded event timeline and paged event navigation. The [synthetic Rorqual audit](docs/evidence/edf-remote/REPORT.md) passed across loose/ZIP/tar/gzip tar/SquashFS sources, with bounded client persistence findings. Event dictionaries and EDF+ annotation decoding and efficient access to later archived windows remain deferred. MEG format support and signal decoding remain separate scope decisions; the initial EDF work does not provide them.

Recognize existing participant/run QC reports and derivative confound tables as useful related resources. Start with explicit report access and recorded motion/FD/DVARS plots, with units, missing values and source evidence. This is a medium-priority follow-up to event/recording preview design (#24), not execution of MRIQC/fMRIPrep or an automatic quality verdict. Scope report-resource handling and safe opening, especially over SSH/from archives, before implementing it.

## Tables and cohort exploration

Build beyond bounded small-table snapshots without presenting unchecked rows as absent. Keep identifiers, dictionaries, join grain and source coverage understandable to researchers. Large-table handling precedes promises of cohort-scale external joins.

- [Large participant/event-table paging (#15)](https://github.com/dlq/bids-explorer/issues/15).
- [Explicit clinical table join design (#30)](https://github.com/dlq/bids-explorer/issues/30).

High-priority directions from the tool comparison, to scope as separate issues before implementation:

- **Find acquisitions across a study:** filter by BIDS entities and effective recorded metadata, such as resting-state BOLD in session 2 with TR below one second; reveal/open results with physical source choices. This complements participant availability. Use bounded background indexing and paged results, and distinguish unchecked or ambiguous metadata from a non-match. Saved queries remain outside the initial scope.
- **Compare acquisition parameters:** compare selected scans and eventually protocol groups across participants/sessions using TR, TE, voxel spacing, dimensions, phase encoding and volume counts. Show recorded/header provenance, missing values and differences without treating heterogeneity as invalid BIDS. Header reads and cohort-wide metadata work must be explicit, bounded and cancellable; define grouping/tolerance rules before collapsing values.
- **Export the current selection:** export participant IDs or an acquisition inventory to a user-selected destination outside source data. Preserve exact identifiers, logical paths, physical source choices, filter/snapshot context and incomplete coverage. Scope this alongside search and large-table work (#15); it does not authorize dataset edits or bulk image extraction.

### Whole-dataset consistency review

Explore a read-only review that brings together modality and session coverage, recorded links between scans, and acquisition parameter differences across participants. Start with a chosen cohort and explicit expectations, such as which modalities should be present in each session. Show absent expected scans, unresolved field-map references, and protocol differences alongside the scope that was checked.

Distinguish confirmed absence, incomplete checks, unreadable or ambiguous sources, and differences that may be intentional. Let users jump from a finding to the relevant scan, table row, or metadata field, with physical source choices where needed. Build on Availability, scan-row navigation (#23), field-map targets (#14), and acquisition comparison. Coordinate with the separate read-only BIDS validation design (#16) so conformance findings have a clear source and meaning.

Scope the first review around existing inventories and bounded metadata reads, with progress and cancellation for large or remote studies. Use a small synthetic study with mixed modalities, intentional protocol differences, and incomplete coverage to test the design. The provisional target is 1.9.0, after source navigation and acquisition comparison.

## Reliable access at scale

Preserve browsing and useful completed work as sources grow, use unsupported compression or become unavailable. Measure filesystem, indexing, extraction, transfer, decoding and rendering separately before optimizing.

- **Remote image persistence.** The [repeat audit](RESEARCH.md#follow-up-with-streamed-image-messages) verified progressive viewing and found no new image bytes in the scanned client profile. Retain the Remote SSH guide’s distinction between image transfer, copies made by earlier versions, and VS Code workspace traces. [Audit issue #41](https://github.com/dlq/bids-explorer/issues/41)
- **Minimize and protect retained remote data.** For local caches and logs managed by BIDS Explorer, assess which data can be omitted and which diagnostics can omit or scrub study paths, participant identifiers, metadata and image content before writing to disk. Include errors and diagnostic exports in that review. Where policy permits and the workflow requires local retention, evaluate encryption at rest, key management and retention limits. For storage managed by VS Code or the operating system, document which controls belong to the deployment. Use synthetic markers to verify that the chosen controls cover the recorded paths.
- [Additional SquashFS compression evaluation (#26)](https://github.com/dlq/bids-explorer/issues/26).
- [Shared image-cache budget reservations across windows (#31)](https://github.com/dlq/bids-explorer/issues/31), included in 1.0.3; verification and recovery limits are recorded in RESEARCH.md and the release record.
- [Unexpected Remote SSH transport-loss recovery (#27)](https://github.com/dlq/bids-explorer/issues/27).
- [Large progressive 4D memory/GPU profiling (#28)](https://github.com/dlq/bids-explorer/issues/28).

## Viewer capabilities

Versions 1.3.0 and 1.4.0 shipped coordinate entry, voxel values, orientation controls, Lightbox, PNG export, Crosshair cutaway, 4D playback and the voxel signal plot. Current behavior and limits belong in the [Imaging reference](docs/EXPLORER_REFERENCE.md#native-imaging-view). Version 1.5.0 adds bounded EDF/continuous EDF+ EEG inspection. Version 1.6.0 adds recorded field-map navigation and VFA/IRT1/MTR collections. The next tentative target is acquisition search in 1.7.0.

Use documented APIs in the packaged NiiVue version. Evaluate selected plugins and derivative overlays as separate investigations, with practitioner workflows, spatial relationships and resource measurements informing any implementation target.

- [NiiVue plugin evaluation and enablement recommendation (#20)](https://github.com/dlq/bids-explorer/issues/20).
- [Explicit derivative image overlay design (#21)](https://github.com/dlq/bids-explorer/issues/21).

### Surface browsing and viewing — release not yet assigned

Extend the logical derivative view and built-in viewer to surface meshes, including GIFTI `.surf.gii` and native FreeSurfer surfaces such as `lh.white`, `rh.pial` and inflated surfaces, including files supplied with a `.surf` extension. Determine the actual format rather than assuming that every `.surf` file has the same encoding. BIDS describes GIFTI surface geometry in its [derivatives format conventions](https://bids-specification.readthedocs.io/en/stable/derivatives/introduction.html#gifti-surface-data-format); native pipeline outputs may coexist under `derivatives/` without following those conventions. Keep format support and BIDS conformance separate.

Present surfaces within participant/session and pipeline context, with readable hemisphere and surface-type labels. Preserve exact filenames, physical sources and choices between duplicate logical paths. Start with opening and inspecting an individual mesh, with rotation, zoom and useful geometry/source information. Evaluate documented APIs in the packaged NiiVue library before choosing the implementation. Surface scalar maps, parcellations and surface-to-volume overlays need separate scope; do not infer spatial alignment from matching participant labels.

Before implementation, create a scoped issue and choose small public or synthetic GIFTI and native FreeSurfer examples. Check recognition and viewing across loose files, ZIP, tar and SquashFS, locally and over Remote SSH. Measure selected-member reads, transfer and mesh memory costs, with cancellation and explicit unsupported-format messages. Keep dataset access read-only and avoid bulk extraction or automatic surface conversion. Assign a release after format/API investigation establishes a practical first scope.

## Validation and later editing workflows

Keep tolerant exploration independent of conformance checking. The intended sequence is explicit read-only validation, then reviewable rename/restructure previews, then a separately designed optional apply workflow. Archive mutation is a separate decision; extracted cache files are not editable originals. Any future writes require per-operation authorization, source rechecks, collision handling, provenance and a tested recovery/rollback strategy.

- [Explicit read-only validation design (#16)](https://github.com/dlq/bids-explorer/issues/16).
- [Read-only rename/restructure preview design (#29)](https://github.com/dlq/bids-explorer/issues/29), following the validation design.

## Deferred directions and open decisions

These remain ideas until a user problem and testable outcome justify a scoped issue:

- **Compare BIDS Explorer with ANCP Lab’s BIDS Manager.** Use the same small public or synthetic study to compare first use, browsing an existing dataset, metadata and image inspection, and how each tool handles dataset changes. Examine the 4D voxel time-series plot, including how the crosshair selects the voxel and how the plot labels time or volume. Examine the EEG/MEG signal viewer, including channel selection, navigation through a recording and how it displays events. Use examples with the relevant recordings. Document BIDS Manager’s conversion, editing and validation workflows alongside BIDS Explorer’s read-only browsing, archive support and Remote SSH access. Identify where the tools complement each other and which usability ideas fit the explorer. The [feature comparison](RESEARCH.md#bids-manager-comparison--november-10-2026) records the documentation review and ideas for the hands-on follow-up. [BIDS Manager documentation](https://ancplaboldenburg.github.io/bids_manager_documentation/index.html)
- Broader recorded dataset relationships, modality-specific channel/electrode/coordinate views and additional image/metadata coordination.
- QC annotations with separate provenance; no implicit source edits.
- Offline browsing, additional persistent/shared metadata caches and branch caching, justified by coverage requirements and measurements.
- Archives nested inside archives, additional tar variants and richer comparison/multiresolution scenes.
- **Possible BIDS Apps terminal assistance:** explore whether terminal guidance or an editable command prepared from selected datasets/participants would help practitioners. Start by establishing a useful workflow and whether documentation alone suffices. Consider local Docker and remote Apptainer/site scheduler environments, explicit app versions, read-only input mounts, separate output/work directories and optional linking of resulting derivatives. A logical archive/shard overlay is not automatically a filesystem input for an app: mounting/staging, storage costs and provenance need a separate design, with no silent bulk extraction. This is an uncertain, unscheduled possibility, not a commitment to install apps, execute commands, manage jobs or build a launcher. Any implementation needs a scoped issue and explicit selection first.
- **Possible read-only workflow awareness:** investigate whether following an externally submitted Slurm job or array would provide useful dataset context without overloading the explorer. Consider explicit job/cluster associations with a dataset, pipeline or participant selection; scheduler state, elapsed time and pending/failure reasons; bounded log access; and navigation to associated outputs. Evaluate a small, on-demand presentation within the existing BIDS context before adding a separate view. Associations and last-observed status could survive reconnects, with stale/unavailable states made clear. Any polling must be bounded, conservative and paused when disconnected; site accounting availability and job-array scale need investigation. Scheduler completion does not establish valid/complete outputs, and scheduler state does not provide a meaningful workflow percentage without workflow-specific evidence. This is an uncertain, unscheduled investigation, separate from BIDS App command preparation and from job submission, cancellation, retry or management. Scope an issue before implementation; no release is assigned.
  - **Nipoppy processing status:** explore linking an existing `processing_status.tsv` to BIDS Availability and showing reported status beside raw and derivative availability. Match participant and session labels and preserve pipeline name, version, and step. Try a small synthetic study to see whether the view helps find participants with both raw sessions and completed preprocessing, and distinguish missing tracker rows from reported incomplete outputs. Keep the source read-only and show when the status table was last read. Nipoppy can submit Slurm job arrays, while its tracker checks for expected outputs. Keep reported processing status separate from scheduler state and leave job submission to Nipoppy. [Nipoppy quickstart](https://nipoppy.readthedocs.io/en/latest/overview/quickstart/index.html) · [Nipoppy HPC guide](https://nipoppy.readthedocs.io/en/latest/how_to_guides/parallelization/hpc_scheduler.html)
  - **CBRAIN task status and outputs:** explore linking an existing CBRAIN task to a BIDS dataset or derivative pipeline. Start with a portal link and evaluate whether the documented API can add useful task status and links to output records. Use a small public or synthetic study to test whether outputs can be associated reliably with participants and sessions and whether that context belongs in BIDS Availability. Check authentication, task and file permissions, and whether output links work without transferring data. [CBRAIN API](https://portal.cbrain.mcgill.ca/swagger)
- Processing execution or Slurm submission remains a separate product decision. A custom renderer is not a current direction.

Use native README/license/citation editors where sufficient. Saved queries are not a current priority. Applying dataset edits has no assigned issue or release until its prerequisite designs are agreed.

## Completed milestones and evidence

Historical implementation detail is kept out of the active backlog. Releases 1.1.0–1.5.0 delivered scan-row navigation, large participant tables, image inspection/export, 4D playback/signal plots and EDF previews; see the [changelog](CHANGELOG.md) and [compatibility records](docs/COMPATIBILITY.md). Follow [CHANGELOG.md](CHANGELOG.md) for shipped changes and these records for checks and their limits:

| Milestone                                             | Evidence                                                                                              |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `0.1.0` — directory browsing                          | [Directory validation](docs/MILESTONE_0.1.0.md)                                                       |
| `0.2.0` — metadata and BIDS interpretation            | [Metadata validation](docs/MILESTONE_0.2.0.md)                                                        |
| `0.3.0` — logical ZIP browsing                        | [ZIP validation](docs/MILESTONE_0.3.0.md)                                                             |
| `0.4.0` — tar/tarball support                         | [Tar validation](docs/MILESTONE_0.4.0.md)                                                             |
| `0.5.0` — SquashFS and shards                         | [SquashFS validation](docs/MILESTONE_0.5.0.md)                                                        |
| `0.6.0` — persistent inventories and reconnect        | [SSH/inventory validation](docs/MILESTONE_0.6.0.md)                                                   |
| `0.7.0` — participant coverage and linked derivatives | [Overview observations](docs/MILESTONE_0.7.0.md)                                                      |
| `0.8.0` — viewer integration and cache lifetime       | [Viewer/cache observations](docs/MILESTONE_0.8.0.md), [compatibility evidence](docs/COMPATIBILITY.md) |
| `0.9.0` — stabilization                               | [Release artifact and compatibility evidence](docs/COMPATIBILITY.md#090-release-artifact)             |
| `1.0.0` — supported core                              | [Release validation](docs/MILESTONE_1.0.0.md), [usability evidence](docs/USABILITY.md)                |
| `1.0.1` / `1.0.2` — distribution and icon             | [1.0.1 verification](docs/MILESTONE_1.0.1.md), [1.0.2 verification](docs/MILESTONE_1.0.2.md)          |

[1.0.3 verification](docs/MILESTONE_1.0.3.md) records that release’s SSH testing limitation. [1.0.4 verification](docs/MILESTONE_1.0.4.md) records the fresh Remote SSH check, upgrade and shared-cache results, and distribution evidence.

### 1.5.0 recording verification

The [candidate and usability record](docs/evidence/edf-1.5.0/REPORT.md) includes physiological EEG, keyboard and dark/light/high-contrast checks, minimum/current installed-VSIX tests and 14 Remote SSH cases. A theme-redraw fix is included. The user confirmed the realistic waveform presentation looked good and VoiceOver announced everything clearly on November 26, 2026. The [synthetic Remote SSH audit](docs/evidence/edf-remote/REPORT.md) and bounded final-candidate marker scan document the checked persistence scope; they do not guarantee retention behavior for every client or mechanism. Further EEG/MEG formats, EDF+ annotation decoding and efficient late archive windows remain separate work under recording preview design (#24).

### 1.6.0 relationship and collection verification

The [release record](docs/MILESTONE_1.6.0.md) includes minimum/current installed-VSIX tests, 52 synthetic Remote SSH cases, keyboard/theme checks and user-confirmed VoiceOver announcements. Multi-axis collections and broader inferred/external relationships remain separate follow-ups.
