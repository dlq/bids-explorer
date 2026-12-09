# Synthetic field-map navigation over Remote SSH

Date: December 9, 2026. Scope: development checks for [field-map navigation #14](https://github.com/dlq/bids-explorer/issues/14), before the 1.6.0 release. No version bump or publication.

## Candidate and environment

- Extension runtime: commit `eab1c7e`, following resolver commit `4775e0a`.
- Development VSIX: manifest version **1.5.0**, unchanged. SHA-256: `3f0bcac763a20f69ac1a0fff8187a2c89cb91f5308fe8470e4651b7a1d6f6a7d`.
- Client: macOS, VS Code **1.150.0**, using its Remote SSH connection and user-approved Duo authentication.
- Workspace host: Rorqual, Linux, Node **v24.22.3**. The harness asserted the candidate extension path, manifest version, Linux host and `ssh-remote` environment.
- The uploaded VSIX hash matched locally. Its extracted payload was temporarily registered with the existing remote VS Code server; the Marketplace installation was preserved. This exercises packaged runtime files through native commands, but does not test the VSIX installation procedure.

An unshipped test extension generated small synthetic data in private remote temporary storage. It used the candidate's registered commands and logical source; it did not replace production code or intercept the pickers. Test-only inspection of the image session and the viewer's diagnostic message established the selected physical source and successful rendering. This instrumentation is not a public integration API.

## Results

All **16 cases passed**:

| Fixture | Inventory | IntendedFor navigation and rendering | B0 identifier navigation and rendering |
| --- | --- | --- | --- |
| Loose files | Resolved | Passed | Passed |
| ZIP members | Resolved | Passed | Passed |
| Gzip tar members | Resolved | Passed | Passed |
| Gzip SquashFS members | Resolved | Passed | Passed |
| Loose files plus duplicate ZIP image | Ambiguous; both physical choices retained | Passed after choosing the ZIP source | Inventory retained both choices; no additional native open |

The five inventory cases plus nine image openings account for 14 cases. The remaining two cases changed a loose JSON sidecar and a ZIP container while the physical-source picker was open. Both native actions refused to open a stale image.

The selected field map was in session 01 and the target BOLD scan in session 02 of the same participant. IntendedFor used a current-dataset `bids::` path. The B0 action followed the field map's `B0FieldIdentifier` to the scan's `B0FieldSource`; reverse B0 navigation was not separately exercised remotely. Each successful native action waited for the relationship and physical-source choices, opened the expected logical scan and retained its physical provenance. The built-in viewer reported one loaded frame, enabled navigation, and rendered the three slice panels plus 3D view.

All **20 physical files/containers** in the five browsing fixture sets retained their SHA-256 hashes. Deliberate stale-source mutations used two separate fixture sets. No research datasets were read or changed.

Direct inventory checks took 11–13 ms in this small, already-browsed synthetic study. Native open/render checks took about 2.2 seconds, with the first loose open about 4.6 seconds. These include deliberately inserted picker waits, diagnostic polling, small fixtures and uncontrolled caches; they are workflow observations, **not** cold-start, large-study, extraction-throughput or SSH wire-byte benchmarks.

## Cleanup and remaining acceptance

The harness closed its image panels and removed its dataset registrations. The original remote extension registry was restored exactly as parsed JSON, including all unrelated entries; only this audit's candidate/harness registrations were replaced or removed. The existing window was disconnected and returned to its original empty local state. No extra VS Code windows were created. Private synthetic fixtures and detailed results remain outside Git in temporary storage and may expire.

Minimum/current installed-VSIX release checks, practitioner usability and spoken accessibility acceptance remain part of 1.6.0 closeout. This test does not rerun the Remote SSH client data-persistence audit, exercise unexpected network loss, benchmark a large participant inventory, or establish coverage for additional SquashFS compression methods. Ordinary unit tests remain network-free.
