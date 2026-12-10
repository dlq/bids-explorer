# BIDS Explorer 1.6.0 — December 9, 2026

## What changed

Follow recorded field-map relationships from a scan: right-click a NIfTI acquisition, choose **Show Field-map Links**, select a relationship, then choose the exact physical scan source. The explorer reports recorded evidence, ambiguity and checked coverage. It follows current-dataset `IntendedFor` paths and same-participant B0 associations; it does not infer image alignment, run correction or follow named external datasets automatically.

Anatomical scans now group matching **Variable flip angle** (`VFA`), **Inversion recovery T1** (`IRT1`) and **Magnetization transfer ratio** (`MTR`) variants. Shared JSON precedes ordered variants, each retaining its image, metadata and physical source. Flip/inversion indices are labels, not measured angles or times. Conflicting variants and incomplete listings remain individually accessible. Multi-axis MTS/MPM/MP2RAGE grouping is deferred.

Contributor guidance now includes a first-contribution walkthrough, task-oriented code map, contract examples and clearer support routes. Type checks, coverage and module-boundary enforcement are stronger. The experimental web component retains a separate delivery track; this extension release does not publish a browser component or portal.

See the [user guide](USER_GUIDE.md), [exact scope and limits](EXPLORER_REFERENCE.md#recorded-field-map-links), [changelog](../CHANGELOG.md#160---2026-12-09) and [GitHub release](https://github.com/dlq/bids-explorer/releases/tag/v1.6.0). Existing registrations/settings need no migration. Dataset exploration remains read-only.

## Candidate verification

Source commit: `965466e2f922b1fa59686d602d73cbf6c81b49ca`, exported into a clean temporary snapshot. Candidate: `bids-explorer-1.6.0.vsix`, 2,294,395 bytes, SHA-256 `1cfa1d870c200cababf5004b37967294e08c023914fbf89fe4ef18b71465170a`.

- Locked installation, formatting, strict types, module boundaries, lint, **269 unit tests**, two boundary tests and the per-file coverage gate passed. Covered production modules: 99.77% lines/statements, 97.90% branches, 100% functions; documented UI/renderer exclusions remain.
- Shared/provider tests passed nine cases with one optional BrainBrowser case skipped. Semgrep/rule tests, the zero-finding dependency audit and all three package-contract tests passed.
- The ordinarily installed VSIX passed **78 native tests on each of VS Code 1.96.0 and 1.150.0** on macOS arm64; two opt-in cases were skipped on each. All 429 installed runtime/media/dependency files matched the VSIX.
- Normal isolated sessions upgraded from the published 1.5.0 VSIX and retained a manual registration and workspace label-column setting. The full suite ran separately in extension-test mode. Only the test driver was a development extension.
- [Candidate CI](https://github.com/dlq/bids-explorer/actions/runs/48391732888) and [CodeQL](https://github.com/dlq/bids-explorer/actions/runs/48391732805) passed; the open CodeQL alert query returned zero.

## Packaged Remote SSH and usability

The same candidate ran in the existing VS Code 1.150.0 Remote SSH window on Rorqual (Linux, Node v24.22.3). Its uploaded checksum and all 429 extracted runtime files matched. Temporary registration exercised the packaged workspace runtime; this was not a remote installer/upgrade test.

| Suite                          | Passing cases | Checked behavior                                                                                                                                                                                    |
| ------------------------------ | ------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Field-map navigation           |            16 | IntendedFor/B0 inventories, native opening, duplicate ZIP/loose choices and loose/ZIP stale-source refusal across loose/ZIP/gzip tar/SquashFS                                                       |
| Acquisition collections        |            25 | Sessionless/multisession native trees, VFA/IRT1/MTR inheritance and variant imaging across loose/ZIP/tar/SquashFS/mixed sources                                                                     |
| Cancellation and 4D regression |            11 | Native choice/staleness/cancellation; known coordinates, voxel values, eight-volume signals, frame selection and Play/Pause for .nii/.nii.gz in loose/ZIP/plain tar/gzip tar/standard gzip SquashFS |

All **52 cases passed**. The additional collection sets retained all 42 physical file/container hashes. Field-map sources retained hashes except deliberate stale-source mutations; 4D sources retained hashes. Two temporary driver issues were corrected without altering the candidate: archive command-return handling and an oversized hand-built SquashFS fixture replaced with standard `mksquashfs` output.

Keyboard checks covered logical expansion, variant opening, metadata filtering/provenance and native relationship/source choices. Light 2026, Dark Modern and Dark High Contrast retained readable text and focus cues. The user confirmed clear VoiceOver announcements on December 9. Long native-picker paths may ellipsize visually; accessible labels retain the full text. This is sampled acceptance, not general accessibility certification.

The original theme and remote 1.5.0 registration were restored, with the latter verified against its backup and in the reloaded Extensions view. Synthetic registrations/editors and remote temporary files were removed; unrelated extensions were preserved. No research datasets were accessed. Tiny synthetic cases do not establish huge-study throughput, SSH byte counts or a new client-persistence audit.

## Final package and publication

Release preparation changes documentation and citation only. The final local package retains all **429 runtime, media and dependency files** byte for byte from the tested candidate. Only `extension/readme.md` and `extension/changelog.md` differ. Formatting/types/boundaries/lint, all 269 unit tests/per-file coverage, Semgrep and the three package-contract tests passed again during closeout. The Marketplace workflow independently runs quality/security, minimum/current integration and CodeQL checks on the release source, then publishes the exact artifact it verified. The final hosted VSIX and `SHA256SUMS` belong on the GitHub release; ZIP metadata can make its checksum differ from the local candidate.

### Distribution verification

Tag `v1.6.0` identifies merged commit `9981810483ddf0c83439a017237dd6ff6a89e26e`. [Post-merge CI](https://github.com/dlq/bids-explorer/actions/runs/48405504995), [CodeQL](https://github.com/dlq/bids-explorer/actions/runs/48405505030) and [Marketplace release](https://github.com/dlq/bids-explorer/actions/runs/48405953420) passed. The final open-alert query returned zero.

The exact hosted VSIX and `SHA256SUMS` are attached to the GitHub release: **2,294,691 bytes**, SHA-256 `76dac5ddbc3a7824d708467d3af1617ec5f995bb94b2f8422a5714e22c5b9d1e`. The public Marketplace catalog reported validated 1.6.0 on December 9, 2026, at 21:24 UTC. Its downloaded VSIX, after decoding HTTP transfer compression, matched the GitHub asset byte for byte. This post-publication documentation update does not move the release tag or republish the package.
