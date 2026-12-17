# BIDS Explorer web prototype

This guide reproduces the prototype from [#47](https://github.com/dlq/bids-explorer/issues/47), now closed. Follow ongoing BrainBrowser research in [dlq/brainbrowser](https://github.com/dlq/brainbrowser).

This standalone research build uses the extension’s BIDS entry recognition, metadata parser and inheritance resolver. The demo generates a two-participant dataset with 3D anatomy and an eight-volume resting-state scan. Open the functional scan to see the root-level repetition time and a scan-specific echo time that overrides the root value.

## Run the local demo with NiiVue

Build the demo from source, serve it locally and open it in a browser with WebGL2. There is no public hosted demo. From the repository root, use the Node version pinned in [`.nvmrc`](../.nvmrc) (`nvm use` if you use nvm). The default NiiVue viewer comes from the lockfile. You can run it without BrainBrowser.

```sh
npm ci
unset BRAINBROWSER_SOURCE
npm run build:prototype
python3 -m http.server 4317 --bind 127.0.0.1 --directory dist/bids-explorer-web
```

Leave the server terminal running and open [the local demo](http://127.0.0.1:4317/prototype/web/). In the synthetic study, expand participant **01**, session **01 · Baseline visit**, then **Functional**. Expand the **rest** BOLD acquisition and open **Image**. With **NiiVue** selected, the viewer displays the scan and lets you step through eight volumes. The metadata shows the inherited repetition time and the scan-specific echo time. When you are done, press **Ctrl+C** in the server terminal.

The web prototype differs from the VS Code extension: the demo uses synthetic data, and the web image viewer reads bounded images in full. The prototype does not provide the extension’s archive, SSH, or progressive-viewing workflows.

### Optional: enable BrainBrowser

If the demo server is still running, press **Ctrl+C** to stop it. Use an upstream checkout at the pinned commit or run the commands below to download the two required files, rebuild the demo and restart the server.

```sh
brain_dir="$(mktemp -d)"
brain_upstream=https://raw.githubusercontent.com/aces/brainbrowser/671e08bf3581ed72bcf68114ee867dde4fe713c4
brain_bundle=build/brainbrowser-2.5.6/brainbrowser.volume-viewer.min.js
mkdir -p "$brain_dir/build/brainbrowser-2.5.6"
curl -fLSs "$brain_upstream/$brain_bundle" -o "$brain_dir/$brain_bundle"
curl -fLSs "$brain_upstream/LICENSE" -o "$brain_dir/LICENSE"
BRAINBROWSER_SOURCE="$brain_dir" npm run build:prototype
python3 -m http.server 4317 --bind 127.0.0.1 --directory dist/bids-explorer-web
```

Reopen [the local demo](http://127.0.0.1:4317/prototype/web/) and choose **BrainBrowser** from the viewer menu. The build checks the SHA-256 of BrainBrowser’s upstream volume bundle. Without `BRAINBROWSER_SOURCE`, NiiVue remains available and choosing BrainBrowser shows an asset setup message. The build stages vendor notices and the BrainBrowser license. Review the upstream AGPL terms and deployment obligations before redistributing the prototype with BrainBrowser. [Pinned BrainBrowser source and license](https://github.com/aces/brainbrowser/tree/671e08bf3581ed72bcf68114ee867dde4fe713c4)

Run `npm run test:prototype` to check metadata precedence, provenance, provider bounds and cancellation. To keep BrainBrowser in the output, pass the same `BRAINBROWSER_SOURCE` when running the test command.

With both viewers built and the demo server running, `node prototype/browser-smoke.mjs` exercises browsing, metadata, viewer switching, frame stepping, resize, provider replacement and cancellation in Chromium. It uses an existing Playwright installation. Set `PLAYWRIGHT_MODULE` to its absolute module path if Playwright is installed outside this project, and optionally set `CHROMIUM_EXECUTABLE` to an existing Chromium binary path. Set `BIDS_WEB_ENGINE=webkit` to run against Playwright WebKit with its browser installed.

## Try a local study

Use **Open a local BIDS folder** and choose a folder with a root-level `dataset_description.json`. The demo indexes the browser's selected file handles and reads a file when requested. It does not upload data or modify the selected files. **Use synthetic study** switches back to the generated fixture.

The web tree shares the extension’s BIDS recognition, display labels, file details and ordering. Exact paths are available on hover. The web tree uses the extension’s acquisition and multi-echo grouping, shows inherited acquisition values, and opens associated JSON, events and gradient files. TSV previews use the same quote-aware parser and show up to 100 rows. Dataset names and inherited task names appear automatically. Participant and session descriptions use explicitly configured TSV label columns. Participant views include in-tree pipelines and separately linked providers.

The optional `BIDS_WEB_DS000114` browser smoke test takes a path to a local copy or subset of OpenNeuro ds000114. Include the root metadata, `participants.tsv`, `sub-01/ses-test/func/sub-01_ses-test_task-overtwordrepetition_bold.nii.gz`, and `sub-01/ses-test/anat/sub-01_ses-test_T1w.nii.gz`. That scan fits the encoded and decoded limits. The tested T1-weighted scan also fits the limit. Large diffusion images in the dataset can exceed it. [OpenNeuro ds000114](https://github.com/OpenNeuroDatasets/ds000114)

## Embed in a host page

Serve the generated tree with its directory structure intact. Load the custom element and assign a provider as a JavaScript property. Use one same-origin deployment for the page, viewer iframe and assets. NiiVue requires WebGL2.

```html
<bids-explorer id="study"></bids-explorer>
<script type="module">
  import '/bids-web/prototype/web/bids-explorer.js';
  import { createPortalProvider } from '/portal/bids-provider.js';

  const explorer = document.querySelector('#study');
  explorer.provider = createPortalProvider();
  explorer.descriptionOptions = { participantColumn: 'label', sessionColumn: 'label' };
  explorer.addEventListener('bids-selection-change', ({ detail }) => {
    // detail includes datasetId and the member's id, logical path, source and revision.
  });
</script>
```

Implement the [DatasetProvider interface](web/provider.ts). Each instance represents one dataset. `list('')` lists its root, and other paths list immediate children. Return one entry per logical folder and one per physical file choice. IDs identify distinct physical files, even if their logical paths match. Report incomplete coverage so the component can withhold incomplete inheritance results. `read(member, maxBytes, signal)` must enforce the byte limit before buffering, honor cancellation and return the exact listed revision or reject.

Set `explorer.derivativeProviders` to the providers explicitly linked to the selected raw dataset. Give each provider a distinct dataset ID. Assign the raw provider before its derivative providers when switching datasets. The component matches exact BIDS participant and session IDs inside the declared roots and the raw dataset’s `derivatives/` directory. The dataset-level `derivatives/` tree remains browsable. A separately linked dataset remains read through its own provider, including when a user opens it from the raw participant tree.

The synthetic demo includes an in-tree pipeline and a separately linked pipeline. Expand participant **01** and **01 · Baseline visit** to see matched derivatives. Sessions **02** and **03** have derivative data only. Expand **Derivatives without a session** for sessionless outputs.

The [CBRAIN integration](cbrain/README.md) registers an **Explore** viewer for a BrainPortal `BidsDataset`. It uses the portal session and an already staged collection.

The prototype opens bounded, complete-buffer 3D and 4D scalar NIfTI-1 images, including gzip, with a 64 MiB limit on both encoded and decoded bytes. It provides slice navigation, voxel and physical position entry where the image records an affine and spatial units, frame stepping, playback at 1, 2, 5 or 10 volumes per second, and a bounded voxel signal trace. The web trace uses recorded NIfTI header time units when present. Portal staging, archive access, progressive viewing and surface rendering remain outside this prototype.

## Sharing implementation with the extension

Keep BIDS interpretation and dataset projections in `src/core`. The desktop and web trees call the same acquisition projection. The browser build also consumes the extension’s file labels, metadata parser, inheritance resolver, and TSV parser directly.

The web provider adapts to `DatasetBrowser` for lazy branch loading, cancellation, coverage and refresh. Both hosts use the same ancestry walk for metadata inventories. The extension keeps its archive and filesystem revision checks. A web provider supplies revision-qualified members and must return the exact revision on read.

Keep filesystem and archive IO in the extension host and behind authorized provider endpoints where needed in the web app. Both targets use the same viewer commands and models for playback, coordinates, and voxel-signal sampling. NiiVue navigation is shared across targets. The web BrainBrowser adapter maps its header axis order to X/Y/Z. The shared asymmetric 8-frame test fixture exercises known coordinates and values through the VS Code and browser adapters. The VS Code sidebar can continue to use native Tree Items and the portal can mount the Custom Element.

## Build targets

| Target                   | Entry point                      | Build and output                                                                                                                           |
| ------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| VS Code extension        | `src/extension.ts`               | `npm run build` compiles the extension host and its webviews. `npm run package` produces a VSIX.                                           |
| Standalone web component | `prototype/web/bids-explorer.ts` | `npm run build:prototype` produces static assets under `dist/bids-explorer-web`. The demo page and CBRAIN can use the same Custom Element. |

Both builds compile their shared `src/core` modules with the target’s TypeScript settings. The VSIX excludes the standalone web target. The web build stages a selected set of browser-compatible modules and viewer assets. Run `npm run check` for both targets’ type checks and the repository’s unit coverage gate. Run `npm run test:prototype` for provider tests and desktop/web parity on the same fixture bytes. Set `BIDS_WEB_DS000114` to include the public fixture in parity and browser runs.
