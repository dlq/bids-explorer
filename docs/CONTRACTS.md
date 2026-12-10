# Source and result contracts, with examples

These examples explain existing types; they do not introduce a replacement provider API. Start with [src/core/directory.ts](../src/core/directory.ts), `resources.ts`, `browser.ts` and the type-only snapshot contracts. The [code map](CODE_MAP.md) connects them to workflows.

## Logical location and physical identity

A logical path says where an element appears in a study. A physical resource says which bytes the user selected. A display label says how it appears on screen. They serve different purposes.

Suppose two shards both contain `sub-001/ses-01/dwi/sub-001_ses-01_dwi.json`. The logical tree may place both under the same participant/session, but source choices remain distinct:

```ts
const first = {
  sourceUri: 'file:///synthetic/shard-a.zip',
  memberPath: 'sub-001/ses-01/dwi/sub-001_ses-01_dwi.json',
  memberIndex: 7,
};
const second = { ...first, sourceUri: 'file:///synthetic/shard-b.zip' };
```

`physicalResourceKey(first)` and `physicalResourceKey(second)` differ. Two identically named ZIP members in the _same_ container also remain distinct through their member ordinals. Never deduplicate by basename, readable label or logical path alone. The same rule applies to provider-qualified objects in the web component.

`DirectoryEntry` is the current adapter/tree record. Its `datasetUri` and `relativePath` provide study context; `uri` identifies the adapter resource; `archive` records the original container/member; `logical.sources` retains the sources behind a projected row. `metadataVersions` represents grouped source versions, not a newly written merged file. Paging callbacks and placement fields carry adapter state. New contributors generally consume these fields rather than construct every variant themselves; copy the closest tiny fixture in a test.

Use the existing `entryKey`, `physicalResourceKey` and archive URI helpers for their documented scopes. `entryKey` also identifies logical navigation rows; it is not a universal physical-resource identifier. Do not parse a UI label to recover identity, or treat the selected temporary image-cache path as original provenance. Keep URI schemes/host context intact and resolve reads through the responsible adapter.

## Snapshots and revisions

A snapshot is captured data plus evidence about its source and checked scope. A revision describes the source state used for a read; it is not a permanent identifier or a cryptographic integrity guarantee. The common `SourceRevision` has size and modification time. Some readers/cache fingerprints perform additional descriptor, inode or checksum checks; follow that reader's contract rather than assuming all revisions are equally strong.

For a metadata-driven open action:

1. Capture the relevant source revisions before reading.
2. Read/resolve within explicit limits, retaining physical provenance.
3. Recheck before publishing a result.
4. If a source picker stays open, recheck again after the choice and before opening.

[src/sources/sourceRevisions.ts](../src/sources/sourceRevisions.ts) coalesces checks by physical source during one operation. `loadLogicalInheritance` verifies before returning; lower-level `captureLogicalInheritance` intentionally returns a guard that its caller must run before using the captured result. Do not remove the final recheck because a previous check passed.

## Coverage and absence

| State      | Meaning in a branch snapshot                                                       | Safe conclusion                                                        |
| ---------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `unknown`  | No current completed check for this branch; cancellation can return to this state. | Nothing can be concluded about missing children.                       |
| `partial`  | Some entries were checked, but a page/source/scope is incomplete.                  | Known entries may be shown; unlisted entries are not confirmed absent. |
| `complete` | This operation checked the defined scope successfully.                             | Absence can be stated within that scope, not across the entire study.  |
| `failed`   | The check failed; an error explains why.                                           | Failure is not evidence that the data do not exist.                    |

For `DatasetBrowser`, coverage refers to **immediate children**, not unexpanded descendants. Other results define their own selected-file, bounded inventory or table-row scope. A complete `func` listing says nothing about an unread derivative dataset. A filter that checked 10,000 of 500,000 rows must not report “no matching participants” as a study-wide conclusion. Follow the result's coverage, error and paging fields together; do not infer completeness from an empty array.

## Cancellation, stale results and ownership

The component that starts work owns its cancellation/lifetime. Pass `AbortSignal` through collectors and readers; check it before work, after awaited IO and between bounded batches. Cancellation is not a missing-data finding. A provider replacement or refresh must prevent old results from overwriting the new selection. For long-lived native choices, use the cancellation-aware picker helpers.

VS Code managers/providers own panels, events and controllers, normally through `context.subscriptions` and disposal methods. Browser controllers own DOM listeners and renderer lifetime. Small rendering helpers receive explicit inputs; for example, `recordingPlot` draws a supplied window and does not read files, send messages or retain recording state.

## Recorded values, interpretation and presentation

Metadata parsing preserves original value text and provenance, including duplicate keys and source ambiguity. JSON inheritance determines applicability within an explicit dataset/pipeline boundary; it does not repair metadata or choose silently between ambiguous sources. `echo-2`, `flip-2` and `inv-2` are filename indices, not measured TE, angle or TI. Units and measured values come from recorded JSON/header evidence.

Changing a readable label must preserve the original path, physical choices and recorded value. Changing display amplitude, crosshair position or the selected image volume must not write source data. Tests should assert those invariants alongside the visible outcome. See [testing policy](../TESTING.md) and [security policy](../SECURITY.md) for bounds and untrusted-input cases.
