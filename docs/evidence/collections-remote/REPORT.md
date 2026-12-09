# Synthetic acquisition collections over Remote SSH

Date: December 9, 2026. Scope: development acceptance for the first [additional acquisition collections (#22)](https://github.com/dlq/bids-explorer/issues/22), ahead of 1.6.0. No version bump, tag, push or publication.

## Candidate and environment

- Runtime commit: `be96120` — VFA flip-index, IRT1 inversion-index and MTR MT-state collections, shared projection and native/web adapter changes.
- Development VSIX manifest version: **1.5.0**, unchanged. SHA-256: `8ac907b1ab03db36112fe6f45e3d0e70dcb3e9574b672b2d075d589f172e504a`.
- Client: macOS, VS Code **1.150.0**, using the existing authenticated VS Code Remote SSH session.
- Workspace host: Rorqual, Linux, Node **v24.22.3**. The test asserted Linux, `ssh-remote`, candidate path and manifest version.
- The uploaded VSIX hash matched locally. Its extracted payload was temporarily registered with the existing remote server. This tests the actual packaged runtime; it does not test the VSIX installer or a version upgrade.

An unshipped workspace extension ran the committed native collection tests against the candidate, with a small bridge to its production metadata reader, followed by additional image checks. Synthetic fixtures lived only in private remote temporary storage. Native commands and the existing image-opening path were used. Test-only image-session inspection and viewer diagnostic messages established physical identity and rendering; these probes are not production integration APIs.

## Results

All **25 cases passed**:

| Source layout | Sessionless and multisession tree checks | VFA metadata and image | IRT1 metadata and image | MTR metadata and image |
| --- | --- | --- | --- | --- |
| Loose files | 2 passed | Passed | Passed | Passed |
| ZIP | 2 passed | Passed | Passed | Passed |
| Gzip tar | 2 passed | Passed | Passed | Passed |
| Gzip SquashFS | 2 passed | Passed | Passed | Passed |
| Mixed loose/ZIP/tar/SquashFS overlay | 2 passed | Passed | Passed | Passed |

The ten native tree cases check collection labels and counts, numerically ordered indices with preserved spelling, MT off/on order, Shared JSON before variants, original variant JSON, missing companions, separate runs/sessions, distinct tree IDs and parents, metadata-inspector opening, conservative same-level JSON ambiguity, and unchanged physical source bytes. They reuse the checked-in sessionless/multisession test cases rather than a second independent implementation of grouping.

The fifteen additional cases expand actual native collection rows and open a selected variant through **Open File**. Each asserts the exact logical path and physical file/container/member, inherited common metadata, and an actual variant value: flip index **10** records **20 degrees**, inversion index **02** records **2.5 seconds**, and **MT on** records `MTState: true`. Index labels remain distinct from these measurements. Each synthetic NIfTI reports one loaded frame, enabled navigation, and the three slice panels plus 3D view. Mixed-overlay checks include a SquashFS inversion image alongside loose and ZIP images.

All **42 physical files/containers** in the five additional image fixture sets retained SHA-256 hashes. The ten tree cases separately compare their modality files/containers byte for byte before cleanup. No research dataset was read or changed.

Tree-case durations were 149–664 ms. Additional metadata-and-render cases took 540–716 ms after the first loose VFA open at about 2.4 seconds. These measurements include test assertions, panel creation/disposal and diagnostic polling with tiny synthetic images and uncontrolled caches. They are not cold-start, large-study, extraction-throughput or SSH wire-byte benchmarks.

## Cleanup and remaining gates

The tests closed their panels and removed their dataset registrations. The original remote extension registry was restored exactly as parsed JSON, preserving unrelated entries. The reused window was disconnected and returned to its initial empty local state; no additional VS Code windows were created. Raw results, test harness and synthetic image fixtures remain outside Git in temporary storage and may expire.

The user had already reviewed the local VFA/IRT1/MTR demo and accepted its appearance. That observation does not replace a spoken accessibility check or complete release usability review. Fresh installed-VSIX minimum/current checks, upgrade checks and the full 1.6.0 release suite remain. This audit does not retest client data persistence, unexpected SSH loss, large-collection performance, other qMRI collection families or additional SquashFS compression methods.
