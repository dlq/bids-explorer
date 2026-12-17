# What BrainBrowser needs to serve as the default viewer

December 16, 2026 · [Closed research issue #47](https://github.com/dlq/bids-explorer/issues/47) · [Earlier source comparison and browser evidence](evidence/brainbrowser/REPORT.md)

Follow ongoing work in [dlq/brainbrowser](https://github.com/dlq/brainbrowser). This comparison records the earlier prototype and proposed experiments. NiiVue remains the default in BIDS Explorer. The first problem to solve is consistent voxel selection. The largest missing feature is 3D voxel rendering with a crosshair cutaway. A first-frame preview is already feasible with the existing BrainBrowser loader.

The target is the [Imaging workflow shipped by BIDS Explorer](EXPLORER_REFERENCE.md#native-imaging-view). Matching every NiiVue library feature would expand the project beyond that goal. The web prototype is a smaller target than the VS Code viewer.

## What we can reuse

- [BIDS Explorer at 74ee94b](https://github.com/dlq/bids-explorer/tree/74ee94b) pins NiiVue 0.69.0. The [web BrainBrowser adapter](../prototype/web/brainbrowser.ts) already supports three slice panels, crosshair events, physical and voxel navigation, value lookup and frame selection. [Shared viewer state](../src/webview/viewerState.ts) supplies playback and signal inspection. Keep the plot, timing precedence, keyboard interaction and sampling limits in BIDS Explorer.
- The [web prototype](../prototype/README.md) currently requires a complete scalar NIfTI-1 buffer and caps encoded and decoded data at 64 MiB. That constraint applies to both web viewers. The extension's [stream reader](../src/webview/niftiStream.ts) recognizes single-file NIfTI-1 and NIfTI-2 headers and limits decoded data to 1 GiB and preview data to 128 MiB. Preserve separate host budgets.
- BIDS navigation, metadata inheritance, archive access, SSH, portal authentication and source identity remain with the host and providers. BrainBrowser should receive checked image data. It does not need credentials or a BIDS parser.

## Findings from the local comparison

The upstream default branch matched the [pinned 2.5.6 source](https://github.com/aces/brainbrowser/tree/671e08bf3581ed72bcf68114ee867dde4fe713c4) when checked. Used Node 22.23.4, macOS, headless Chromium 151.0.7922.34 with SwiftShader, the hash-checked upstream volume bundle and the shipped web adapters. All inputs were synthetic. These were temporary experiments outside the application. The instructions below describe how to turn them into regression tests.

### Voxel numbers can identify different locations

Start with [viewerFixture(8)](../src/test/viewerFixture.ts), an asymmetric 32 × 40 × 24 int16 image. Give each adapter fresh identical bytes. Set frame index 3 (volume 4) and enter zero-based voxel (9, 17, 8). Keep the sform translation (−32, −50, −36) mm and change only its linear part. The numbers below are adapter readouts.

| Linear transform from stored indices | NiiVue position in mm | BrainBrowser position in mm | NiiVue value | BrainBrowser value |
| ------------------------------------ | --------------------- | --------------------------- | -----------: | -----------------: |
| (2i, 2.5j, 3k)                       | (−14, −7.5, −12)      | (−14, −7.5, −12)            |           99 |                 99 |
| (−2i, 2.5j, 3k)                      | (−76, −7.5, −12)      | (−50, −7.5, −12)            |          112 |                 99 |
| (−2.5j, 2i, 3k)                      | (−107, −16, −12)      | (−54.5, −16, −12)           |          133 |                 91 |

With the reflected image, entering the physical point (−50, −7.5, −12) mm produced **99 in both**. NiiVue reported voxel (22, 17, 8) and BrainBrowser (9, 17, 8). This isolates a difference in the exposed index conventions. It does not establish a left/right error in rendered pixels. The BrainBrowser adapter reorders axes using header order. The [NiiVue adapter](../src/webview/niivueNavigation.ts) exposes RAS-oriented indices.

Both adapters agreed at the sampled physical point for an oblique rotation, shear, qform only, conflicting translations with equal positive form codes, and slope 2 with intercept −7 (value 191 at frame index 3). A boundary check at the original first voxel returned zero. These spot checks do not establish general affine correctness.

### A preview can reuse the existing reader

Feed a single decoded stream of the same fixture to `readNiftiStream`. Supply exactly 352 header and extension bytes plus 61,440 frame bytes. Withhold the rest until the callback opens the preview using `openBrainBrowser`, selects (9, 17, 8) and waits two animation frames. The adapter reported one frame, three canvases and value 87. Release the remaining bytes, close the stream and open the resulting 491,872-byte image in a fresh iframe. Restoring the position and selecting the eighth frame returned 115.

This demonstrates buffer compatibility. It used two separate viewer instances, an uncompressed in-memory stream and a manually restored position. Network latency, gzip integrity, continuous on-screen replacement, cancellation, memory usage and actual paint timing still need measurement.

## Implementation order and completion criteria

### 1. Agree on coordinates before sharing more state

**BIDS Explorer adapter first.** Define one zero-based RAS voxel convention for UI commands and readouts. Explicitly map stored indices, viewer indices and physical coordinates in both directions, including reversed axes. Preserve the selected physical point across viewer changes only when a valid transform and units exist. Keep slice display convention separate. Show when the transform is unavailable or two forms disagree.

**Done when** the table above becomes an automated two-viewer test. Verify direct entry, clicks, world round trips, edge voxels, all eight signal samples and left/right landmarks against independently calculated fixture values. Include permutations, negative steps, oblique slices, anisotropy, missing units and singular transforms. Check how each backend selects qform or sform. Ask upstream for explicit transform and orientation accessors if the public API cannot express the mapping.

### 2. Modernize the embeddable volume viewer

**BrainBrowser upstream.** Provide an importable volume module, type declarations, scoped configuration and keyboard events, in-memory colour maps, async load errors, cancellation, resize, event unsubscription and deterministic disposal. Keep published asset paths compatible with local, offline and strict webview deployments. The current adapter synthesizes a file input for grayscale and uses an iframe for isolation. The [viewer](https://github.com/aces/brainbrowser/blob/671e08bf3581ed72bcf68114ee867dde4fe713c4/src/brainbrowser/volume-viewer.js#L411) attaches document keyboard handlers and the [render loop](https://github.com/aces/brainbrowser/blob/671e08bf3581ed72bcf68114ee867dde4fe713c4/src/brainbrowser/volume-viewer/modules/rendering.js#L66) reschedules itself.

Replace the [Grunt/Bower build](https://github.com/aces/brainbrowser/blob/671e08bf3581ed72bcf68114ee867dde4fe713c4/package.json) incrementally with a locked, reproducible module build and browser CI. Inventory bundled decompression code, workers and local patches before updating dependencies. Keep the modified three.js surface renderer on a separate track. Coordinate with [upstream test work](https://github.com/aces/brainbrowser/pull/374).

**Done when** two viewers operate independently and repeated mount, load, cancel and dispose cycles leave no active listeners, workers or animation callbacks from removed viewers. Track heap and graphics resources over repeated cycles. Test keyboard focus, resizing, touch, hidden tabs and context loss.

### 3. Complete the slice workflow and progressive delivery

**BIDS Explorer and BrainBrowser.** Add capability flags and optional display commands alongside the existing navigation adapter. Implement single-plane and three-plane layouts, neurological/radiological switching, window limits, grayscale/viridis/hot maps, crosshair visibility, zoom and reset. Compose a bounded Lightbox of up to 24 slices and captioned PNG export up to 2,048 pixels on the long edge in the host. Verify cursor picking and annotation orientation after every layout change.

Use an abortable provider stream and the existing first-frame reader. Start with the two-buffer approach above. Add an upstream volume replacement API if teardown, state restoration or memory costs demand it. Cover supported scalar types, signedness, endianness, scaling, invalid lengths, gzip and NIfTI-2. Decide whether a shared decoder or upstream loader owns NIfTI-2. Retain explicit NiiVue fallback for unsupported inputs while experimenting.

**Done when** a throttled single request shows a usable preview before transfer ends and preserves position, colour map and window on completion. A cancelled or superseded load cannot update the new scan. Compare bytes, first usable frame, full-load time, peak memory and cancellation against NiiVue using the same input and host. Test corrupt gzip through EOF.

### 4. Add 3D voxel rendering and the crosshair cutaway

**Dedicated renderer work.** BrainBrowser's mesh viewer handles surfaces. The shipped default layout needs a volume renderer that samples voxels. Prototype GPU volume ray casting behind a narrow interface with texture limits, camera controls, frame changes, synchronized crosshair and explicit resource cleanup. Begin with the full volume, then remove the intersection of three anatomical half-spaces through the crosshair. Clipping away the union would remove seven corners.

**Done when** three planes plus 3D and 3D-only views work. All eight corner selections follow the crosshair and remain anatomically stable across camera rotation, display convention changes and reflected/permuted inputs. The default removes the right/anterior/superior corner. Verify with independently labelled asymmetric data. Report unsupported graphics configurations and retain a usable slice view.

## Decision before changing defaults

A browser pilot can proceed with validated slice-only capabilities. Keep the extension on NiiVue until the full workflow passes in minimum and stable VS Code on macOS, Linux and Windows, plus a representative remote session. Run browser checks in Chromium, Firefox and Safari and record memory, responsiveness and accessibility results. Keep surface viewing, overlays, DICOM and plugin evaluation separate from this decision.

Agree on upstream maintenance and release ownership before investing in a new renderer. Review the [BrainBrowser AGPL license](https://github.com/aces/brainbrowser/blob/671e08bf3581ed72bcf68114ee867dde4fe713c4/LICENSE), notices and source delivery for each proposed web, portal and VSIX artifact before redistribution. The existing isolated iframe does not settle licensing. No switch or release is scheduled.
