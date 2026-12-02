# BIDS Explorer web prototype

This standalone research build uses the extension’s BIDS entry recognition, metadata parser and inheritance resolver. The demo generates a two-participant dataset with 3D anatomy and an eight-volume resting-state scan. Open the functional scan to see the root-level repetition time and a scan-specific echo time that overrides the root value.

## Run the demo

From the repository root, use the Node version specified in `.nvmrc` and install dependencies with `npm ci`. NiiVue comes from the lockfile. To enable BrainBrowser, use an upstream checkout at the pinned commit or download the two required files as shown here.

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

Open [the local demo](http://127.0.0.1:4317/prototype/web/). The build checks the SHA-256 of BrainBrowser’s upstream volume bundle. Without `BRAINBROWSER_SOURCE`, NiiVue remains available and choosing BrainBrowser shows an asset setup message. The build stages vendor notices and the BrainBrowser license. Review the upstream AGPL terms and deployment obligations before redistributing the prototype with BrainBrowser. [Pinned BrainBrowser source and license](https://github.com/aces/brainbrowser/tree/671e08bf3581ed72bcf68114ee867dde4fe713c4)

Run `npm run test:prototype` to check metadata precedence, provenance, provider bounds and cancellation. To keep BrainBrowser in the output, pass the same `BRAINBROWSER_SOURCE` when running the test command.

With both viewers built and the demo server running, `node prototype/browser-smoke.mjs` exercises browsing, metadata, viewer switching, frame stepping, resize, provider replacement and cancellation in Chromium. It uses an existing Playwright installation. Set `PLAYWRIGHT_MODULE` to its absolute module path if Playwright is installed outside this project, and optionally set `CHROMIUM_EXECUTABLE` to an existing Chromium binary path.

## Embed in a host page

Serve the generated tree with its directory structure intact. Load the custom element and assign a provider as a JavaScript property. Use one same-origin deployment for the page, viewer iframe and assets. NiiVue requires WebGL2.

```html
<bids-explorer id="study"></bids-explorer>
<script type="module">
  import '/bids-web/prototype/web/bids-explorer.js';
  import { createPortalProvider } from '/portal/bids-provider.js';

  const explorer = document.querySelector('#study');
  explorer.provider = createPortalProvider();
  explorer.addEventListener('bids-selection-change', ({ detail }) => {
    // detail contains the selected member's id, logical path, source and revision.
  });
</script>
```

Implement the [DatasetProvider interface](web/provider.ts). Each instance represents one dataset. `list('')` lists its root, and other paths list immediate children. Return one entry per logical folder and one per physical file choice. IDs identify distinct physical files, even if their logical paths match. Report incomplete coverage so the component can withhold incomplete inheritance results. `read(member, maxBytes, signal)` must enforce the byte limit before buffering, honor cancellation and return the exact listed revision or reject.

For a CBRAIN adapter, use the selected `BidsDataset` Userfile as the dataset scope. Implement listing and selected-member reads behind portal-authorized endpoints. The server should check every request against the user's access to the dataset and resolve resource IDs and revisions inside that collection. A CBRAIN host can assign a new provider when the selected dataset changes. The demo uses an in-memory provider and has no portal-specific endpoint dependencies.

The prototype opens bounded, complete-buffer 3D and 4D scalar NIfTI-1 images, including gzip, with a 32 MiB limit on both encoded and decoded bytes. It provides slice navigation and frame stepping. Portal staging, archive access, progressive viewing and surface rendering remain outside this prototype.
