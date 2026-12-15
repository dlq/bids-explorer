# Compatibility and stabilization evidence

The current scope below describes the 1.6.0 extension. Later sections retain dated test environments and results; old test counts and tooling findings are not current totals. See the [Explorer reference](EXPLORER_REFERENCE.md) for feature and format limits.

## Current supported scope

BIDS Explorer supports **macOS, Linux, and Windows** with **desktop VS Code 1.96 or newer**. Use a trusted, non-virtual workspace with ordinary file access on the workspace host. Remote SSH uses the remote workspace host's filesystem. Archive readers ship with the extension. No external Python or system archive tools are required, and the standalone NiiVue extension is optional. Browser-only VS Code and arbitrary remote filesystem URI schemes are unsupported.

| Source            | Supported scope                                                                                                                                                                                                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Directory         | Ordinary directories and regular files through workspace-host `file:` URIs                                                                                                                                                                                                                                 |
| ZIP               | Unencrypted stored or Deflate members within the limits in [ZIP.md](ZIP.md)                                                                                                                                                                                                                                |
| Tar               | POSIX ustar headers in `.tar`, `.tar.gz`, or `.tgz`. Inventory and member scans are sequential. See [TAR.md](TAR.md).                                                                                                                                                                                      |
| SquashFS          | SquashFS 4.0 with uncompressed or gzip metadata and data blocks. Unsupported shards can yield partial coverage. See [SQUASHFS.md](SQUASHFS.md).                                                                                                                                                            |
| Progressive NIfTI | `.nii` and `.nii.gz`, up to 1 GiB decoded. The first-frame budget is 128 MiB. Archive extraction is limited to 512 MiB per selected member.                                                                                                                                                                |
| EEG recordings    | Ordinary EDF and continuous EDF+ with known duration: 1–8 channels and up to 30 seconds per bounded waveform request. Archive member-prefix scans are capped at 16 MiB. EDF+D/unknown-duration recordings retain technical summaries. Other EEG/MEG formats and EDF+ annotation decoding are not included. |

Interactive installed-package testing covers macOS arm64 clients and Rorqual Linux x64 over Remote SSH. On the development branch, hosted CI exercises synthetic extension-host workflows on VS Code 1.96.0 and stable with software WebGL on Linux, Windows and macOS. On Windows hosts, ZIP/tar inventories and SquashFS availability snapshots fall back to live scans because the filesystem mode bits cannot establish a private cache directory. The Windows fix for reopening sessions and scans tables is pending release after 1.6.0. Interactive Windows desktop testing and other SSH hosts remain unverified. Dated records below describe the specific versions, fixtures and limits of each check.

## Historical 0.8.0 installed-package pass

The November 6, 2026 pass used a fresh source export of `v0.8.0` (`0b98c8b`), a locked dependency install, and one newly built VSIX. The test cases used synthetic BIDS-like data. These results describe the configurations exercised in this pass.

| Source             | macOS arm64, VS Code 1.96.0         | macOS arm64, VS Code 1.145.2        | Rorqual Linux x64, Remote SSH 1.145.2 |
| ------------------ | ----------------------------------- | ----------------------------------- | ------------------------------------- |
| Ordinary directory | Loose `.nii` and `.nii.gz` rendered | Loose `.nii` and `.nii.gz` rendered | Both NIfTI suffixes rendered          |
| ZIP                | Both NIfTI suffixes rendered        | Both NIfTI suffixes rendered        | Both NIfTI suffixes rendered          |
| POSIX ustar        | Archived `.nii.gz` rendered         | Archived `.nii.gz` rendered         | Archived `.nii.gz` rendered           |
| Gzip POSIX ustar   | Archived `.nii.gz` rendered         | Archived `.nii.gz` rendered         | Archived `.nii.gz` rendered           |
| SquashFS 4.0       | Archived `.nii.gz` rendered         | Archived `.nii.gz` rendered         | Archived `.nii.gz` rendered           |

Both local profiles installed the VSIX in isolated extension directories. The viewer checks observed the first-frame status and both loaded frames. For archive cases, the harness also compared extracted bytes with the fixture. Rorqual host checks used the compiled extension code from the checksum-matched VSIX in two independent SSH sessions. They compared decoded fixture bytes and exercised ZIP replacement and refresh.

## Scale and recovery

In the same November 6 0.8.0-source pass, a synthetic directory held 5,000 participants with one session and an anatomical folder each. The host probe measured the immediate logical dataset listing, a repeat from the in-memory snapshot, and one participant expansion. It added a participant, refreshed, cancelled the next listing, verified the old 5,000-row snapshot remained visible, and retried successfully with 5,001 rows.

| Host              | Initial listing | Cached listing | Participant expansion | Refresh retry |
| ----------------- | --------------: | -------------: | --------------------: | ------------: |
| macOS arm64       |           45 ms |          <1 ms |                  1 ms |         33 ms |
| Rorqual Linux x64 |           66 ms |          <1 ms |                  1 ms |         52 ms |

These are single host-side runs with uncontrolled filesystem caches. The numbers exclude VS Code rendering and SSH transport. The Rorqual probe used VS Code's server Node binary with reduced thread pools.

In two separate Rorqual SSH sessions, the baseline read all five sources. After the ZIP changed, the old member reference was rejected and a refreshed listing returned the replacement member. The Remote SSH viewer passed all seven cases before and after a deliberate disconnect. The server logged a graceful disconnect. Reopening the same workspace in a separate disposable VS Code profile started a fresh extension host and returned identical results. Earlier startup attempts hit the host's 512-task quota. Stopping four extension hosts from completed synthetic tests freed capacity. Persistent ZIP and tar inventory reuse has separate reconnect evidence. [0.6.0 Remote SSH validation](MILESTONE_0.6.0.md)

## Build and security

That 0.8.0-source snapshot passed the 157 unit tests, packaging and Semgrep. Both VS Code versions passed 43 integration tests, with one opt-in test pending in each run. The dependency audit reported zero runtime findings and no high or critical findings overall. The full audit reported 13 moderate and one low finding in development tooling.

## 0.9.0 candidate pass

On November 6, 2026, a fresh copy of the current source changes was built after a locked dependency install. The candidate retained manifest version `0.8.0` for this pre-release check. The VSIX SHA-256 was `fe2d03de3a30e8fb295a2f2a09a0f617e0decf7047d967ebbc4276ac17736508`, verified on macOS and Rorqual.

| Candidate check           | macOS arm64, VS Code 1.96.0                           | macOS arm64, VS Code 1.145.2 | Rorqual Linux x64, Remote SSH 1.145.2               |
| ------------------------- | ----------------------------------------------------- | ---------------------------- | --------------------------------------------------- |
| Default NIfTI viewer      | 7 synthetic cases passed                              | 7 synthetic cases passed     | 7 synthetic cases passed before and after reconnect |
| JSON metadata preview     | Directory, ZIP, ustar, gzip ustar and SquashFS passed | Same five formats passed     | Same five formats passed before and after reconnect |
| Full extension-host suite | 44 passed, 1 opt-in pending                           | 44 passed, 1 opt-in pending  | Synthetic smoke tests above                         |

The local runs installed the VSIX into separate test profiles. The remote runs loaded the checksum-matched VSIX contents in a synthetic Remote SSH workspace. The first successful run closed the remote connection. Reopening the workspace ran the same checks in a different remote extension-host process. The NIfTI checks confirmed the first-frame preview and both loaded frames. Archived images were also checked against the fixture bytes. JSON checks waited for the rendered preview and confirmed the recorded fields.

The 5,000-participant synthetic host probe listed the dataset in 52 ms locally and 64 ms on Rorqual. Repeat listings took under 1 ms. Cancellation retained the prior listing, and refresh returned the new participant. In a separate Rorqual session, an old ZIP reference was rejected after the archive was replaced, and refreshing exposed the new member.

The published UKB collection contained 12 gzip SquashFS images at the time of this check. The candidate indexed 62,051 participants in 112.8 seconds. A separate SSH invocation loaded the persisted index in 359 ms without rebuilding. Both invocations returned the same first page after paging forward and back. These measurements are host-side and exclude VS Code rendering and transport.

A local synthetic participant table was visually checked in Dark Modern and Dark High Contrast. Keyboard focus reached the column disclosure controls and row filter. Filtering reduced two rows to the expected one. The keyboard walkthrough also focused the logical tree, opened the dataset description, found a field by its readable label, opened Participant Availability from the dataset context menu and applied a participant filter. The completed availability view showed the correct count, with a minor singular-label issue. Full screen-reader testing and theme coverage across the other previews remain open.

The clean source passed formatting, type checking, lint, coverage and all 157 unit tests. The Semgrep rule tests and source scan passed. The dependency audit reported no runtime findings and 13 moderate and one low finding in development tooling, with no high or critical findings.

## 0.9.0 release artifact

The local release VSIX is `bids-explorer-0.9.0.vsix`, SHA-256 `44f81550f8f7fe3fd2c4d7c3763fe130de7a428587bfd8eaa3c34bc021f3bcaa`. Its 390 packaged runtime files matched the candidate byte for byte. The installed release passed the seven NIfTI cases and all five metadata source cases on VS Code 1.96.0 and 1.145.2. The release source passed 157 unit tests and 44 extension-host tests on each VS Code version, with one opt-in test pending on each. Semgrep passed. The dependency audit found no runtime, high or critical findings. Rorqual verified the release checksum and reran the synthetic host read and stale ZIP recovery checks successfully. The Remote SSH rendering and reconnect evidence above used the runtime-identical candidate.

## Usability follow-up

The November 7, 2026 [usability record](USABILITY.md) adds development-host checks of gradient and inherited-metadata previews in dark and high-contrast themes, named image controls, keyboard frame selection and dataset-history opening. The follow-up adds user-assisted VoiceOver announcements, reload recovery and keyboard-accessibility fixes. It distinguishes manual observations, automated checks and installed-package verification.

## 1.0.0 release validation — November 7, 2026

The fresh locked source snapshot passed 169 unit tests and all 58 extension-host tests on each of VS Code 1.96.0 and 1.145.2, including the public tarball and logical-layout image fixtures. The installed 1.0.0 package passed all seven NIfTI cases and JSON previews for directory, ZIP, ustar, gzip ustar and SquashFS on both versions. Image sidebar and four-quadrant rendering states were checked as well.

The checksum-matched package passed the same synthetic image, metadata and sidebar checks in a Rorqual Remote SSH workspace before and after an isolated client reconnect. The final package preserves all 394 candidate runtime files byte for byte; documentation and release metadata are the only packaging changes. Semgrep passed; the audit found zero runtime vulnerabilities and 13 moderate plus one low development-tooling finding. See the [release record](MILESTONE_1.0.0.md) for scope and limitations.

## Published 1.0.1 and 1.0.2 patches

[1.0.1 verification](MILESTONE_1.0.1.md) records the security hardening, installed sample/format checks and hosted minimum/current CI. [1.0.2 verification](MILESTONE_1.0.2.md) records the icon-only runtime-equivalent patch and the validated Marketplace artifact/icon. Historical test counts above are not current suite totals; consult the relevant release record and CI run.

## 1.0.3 maintenance patch

[1.0.3 verification](MILESTONE_1.0.3.md) records 178 unit tests, 58 local integration tests per VS Code version, artifact/security checks and seven separate-process cache tests using packaged code on Rorqual’s shared home filesystem. A fresh interactive Remote SSH viewer check was blocked by connection timeouts; the user explicitly authorized release with that limitation. This does not extend the historical interactive SSH or Windows compatibility claims.

## 1.0.4 maintenance patch

The [1.0.4 verification record](MILESTONE_1.0.4.md) covers the installed upgrade, shared cache across two local windows, and a fresh synthetic Rorqual Remote SSH viewer and metadata check.

## Large participant table benchmark on Rorqual

The development build opened a synthetic `participants.tsv` with 500,000 data rows and four columns from a gzip SquashFS archive in VS Code 1.146.0 over Remote SSH. The TSV was 17.0 MB before compression and the archive was 1.72 MB. Each action checked all 500,000 rows and returned at most 50 result rows to the preview.

| Operation                           |             Time |       Range |
| ----------------------------------- | ---------------: | ----------: |
| Open and render first page          | 5.60 s (one run) |           — |
| Next page                           |    0.80 s median | 0.73–0.91 s |
| Previous page                       |    1.02 s median | 0.71–1.13 s |
| Filter for 100 matches near the end |    1.17 s median | 0.77–1.38 s |
| Filter with zero matches            |    0.94 s median | 0.93–0.98 s |

Paging and filtering each ran three times. Timings include reading and decompressing the member on Rorqual, the Remote SSH round trip, and rendering the result. The first-page measurement also includes opening the preview after the archive member was located. A separate host-only run on a smaller, two-column synthetic loose TSV with the same row count gave medians of 238 ms for the first page, 219 ms for the next page, 239 ms for the late-match filter, and 235 ms for the zero-match filter. The real UKB table remains unbenchmarked.

The packaged 1.2.0 candidate repeated this workflow on VS Code 1.146.0 over Remote SSH. The first page rendered in 4.61 s. Across three runs, median times were 1.49 s for the next page, 1.15 s for the previous page, 1.10 s for the 100-match filter and 0.82 s for the zero-match filter. Each scan checked all 500,000 rows.

## 1.3.0 image inspection and PNG export

The 1.3.0 candidate passed 192 unit tests and 60 extension-host tests each on VS Code 1.96.0 and current stable on macOS. Hosted CI also passed on Linux with minimum and current stable VS Code. CodeQL completed with zero open alerts at release. [CI](https://github.com/dlq/bids-explorer/actions/runs/43910540533) · [CodeQL](https://github.com/dlq/bids-explorer/actions/runs/43910540528)

Over Remote SSH on Rorqual, the packaged build opened a synthetic loose NIfTI image, displayed two axial slices in Lightbox and saved the view through the VS Code save dialog. The resulting 1028 × 1324 PNG was verified to contain both slices, orientation markers and the caption. The Marketplace download matches the VSIX attached to the [GitHub release](https://github.com/dlq/bids-explorer/releases/tag/v1.3.0).

## 1.4.0 candidate verification

On November 19, 2026, the candidate built from commit `a32bf8d` with the manifest and lockfile set to 1.4.0 passed the following checks before release publication.

- Clean install, formatting, type checking, linting and 196 unit tests with the per-file coverage gate.
- Full extension-host suite on macOS arm64 with VS Code 1.96.0 and 1.147.0, each with 60 passing tests and two opt-in examples skipped.
- Semgrep and its rule tests, dependency audit with zero reported vulnerabilities, and both package-contract tests.
- The same VSIX contents loaded in isolated profiles on both local VS Code versions and in VS Code 1.147.0 over Remote SSH on Rorqual.

Each packaged run exercised these six synthetic sources through the logical BIDS tree.

| Source        | Selected image   | Minimum local | Current local | Remote SSH |
| ------------- | ---------------- | ------------- | ------------- | ---------- |
| Loose file    | `.nii`           | Passed        | Passed        | Passed     |
| Loose file    | `.nii.gz`        | Passed        | Passed        | Passed     |
| ZIP           | `.nii.gz` member | Passed        | Passed        | Passed     |
| Tar           | `.nii` member    | Passed        | Passed        | Passed     |
| Gzip tar      | `.nii.gz` member | Passed        | Passed        | Passed     |
| Gzip SquashFS | `.nii.gz` member | Passed        | Passed        | Passed     |

The images contained 24 volumes of 16 × 16 × 16 float32 voxels with known values. Checks covered Play and Pause, changing speed during playback, synchronized slider and plot readouts, crosshair-driven trace changes, rendered plot pixels, and the default cutaway camera. JSON TR supplied regular timing; the ZIP case used irregular `VolumeTiming` values. SHA-256 comparisons confirmed that every synthetic source file remained unchanged.

The initial broader minimum-version run timed out waiting for Lightbox PNG capture. A repeat with the test window kept visible passed, including PNG capture. Animation and capture checks need a visible renderer. These checks cover small synthetic images. Large-4D throughput and memory/GPU profiling remain tracked in [issue #28](https://github.com/dlq/bids-explorer/issues/28).

The original pre-release candidate was 2,243,389 bytes, SHA-256 `b0b8403a0c3c98ea879c9eeceff841ec3f95f98fe1ca7fbbd131df6cb60f1e43`. Its uploaded Remote SSH copy had the same checksum. Disposable test windows were closed and the temporary Rorqual fixture directory was removed.

### 1.4.0 release packaging

The release preparation updates the Marketplace description and changelog. A comparison of every file in the final local VSIX against the tested candidate found changes only in `extension/readme.md` and `extension/changelog.md`. All runtime and dependency files are identical. The [GitHub release](https://github.com/dlq/bids-explorer/releases/tag/v1.4.0) carries the published VSIX and its SHA-256 checksum.

Hosted stable-VS-Code CI exposed an observation race in the NIfTI regression test. A routine image update could replace inspection-only camera and clip-plane fields before an assertion read them. The observer now retains the latest inspection fields across routine updates and waits for the expected reset camera snapshot, preserving the cutaway assertions. This correction changes test code only.

The released version is tagged at `f1c1c61`. [CI](https://github.com/dlq/bids-explorer/actions/runs/44586835440), [CodeQL](https://github.com/dlq/bids-explorer/actions/runs/44586835332) and the [publication workflow](https://github.com/dlq/bids-explorer/actions/runs/44587161077) passed. The validated Marketplace catalog listed 1.4.0 on November 19, 2026. Its public VSIX matches the GitHub release asset byte for byte, SHA-256 `3f24a88dad72397267fe370e3f5c062e1236860cf935264d459624da7d3bcb16`.

## 1.5.0 EEG recording checks

The [synthetic EDF Remote SSH report](evidence/edf-remote/REPORT.md) covers 30 instrumented cases on VS Code 1.147.0 / Remote SSH 0.128.0 on Rorqual: loose files, ZIP, tar, gzip tar and gzip SquashFS, including event navigation and channel metadata. It records rendered-action timing, JSON-equivalent bridge payload sizes, checked prefix limits and a bounded persistence audit through close/reload/reconnect. No study files changed. This is development-class evidence, not the installed 1.5.0 artifact or a physiological EEG usability claim. The November 26 [1.5.0 candidate](evidence/edf-1.5.0/REPORT.md) passed full integration suites on VS Code 1.96.0 and 1.148.0 and ten installed-VSIX EEG cases on each version, including physiological EDF+C and synthetic EDF across all five source types. The usability pass found and fixed canvas recolouring after theme changes. The same VSIX passed 14 Remote SSH cases on Rorqual, including explicit large-ZIP read-budget refusals and unchanged source hashes. A bounded post-preview client marker scan found no tested content/sample markers. The user also approved the realistic EEG presentation and confirmed clear VoiceOver announcements on November 26, 2026. The candidate checksum and precise test limits are recorded in the linked report.

### 1.5.0 release packaging

The user completed the physiological EEG usability and VoiceOver checks and authorized release on November 26, 2026. A clean locked install, all 222 unit tests/per-file coverage gates, formatting/types/lint, Semgrep, the dependency audit and VSIX contract checks passed. The audit reported zero vulnerabilities.

The local release package is 2,276,716 bytes, SHA-256 `5d8ff3d5285b895b2a0e22b193c2aea34b323c42c61362c4662a21a11db9742f`. All **417 runtime, media and dependency files** match the candidate tested on minimum/current VS Code and Rorqual byte for byte. Only the packaged README, changelog, manifest description/keywords and VSIX metadata changed for release. No new data-reader or viewer behavior was introduced after those checks.

The fresh CodeQL scan raised three findings in synthetic unit-test readbacks/mutation; each was reviewed and dismissed as used in tests with individual evidence. No production exclusions were added. [Review record](CODEQL_REVIEW.md#150-edf-test-fixture-review)

The Marketplace workflow runs minimum/current integration, quality, security and CodeQL checks on the release source before publishing its exact tested artifact. ZIP metadata can make that hosted artifact's checksum differ from the local package; the final distributed VSIX and its `SHA256SUMS` are attached to the [1.5.0 GitHub release](https://github.com/dlq/bids-explorer/releases/tag/v1.5.0). The [candidate report](evidence/edf-1.5.0/REPORT.md) records the opt-in test limits and the bounded persistence findings.

## 1.6.0 relationships and acquisition collections

The [1.6.0 verification record](MILESTONE_1.6.0.md) records the clean-snapshot checks, installed VSIX upgrade and 78 passing native tests on each of VS Code 1.96.0 and 1.150.0, plus 52 packaged-runtime Remote SSH cases on Rorqual. It distinguishes the tested candidate from the final documentation/package rebuild. Keyboard, light/dark/high-contrast and user-assisted VoiceOver checks passed. Supported collection families are VFA, IRT1 and MTR; wider multi-axis grouping is deferred. These synthetic checks do not establish large-study performance or a new client-persistence audit.
