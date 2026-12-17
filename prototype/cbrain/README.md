# BrainPortal Explore

This guide reproduces the prototype from [#47](https://github.com/dlq/bids-explorer/issues/47), now closed. Follow ongoing BrainBrowser research in [dlq/brainbrowser](https://github.com/dlq/brainbrowser).

Explore adds a read-only viewer to the **BidsDataset** Userfile page in CBRAIN. The overlay uses the public BidsDataset model from the [CBRAIN neuro plugin](https://github.com/aces/cbrain-plugins-neuro) and Rails’ Zeitwerk model loader. It was developed against the local Rails 8 BrainPortal build.

## Install on a local portal

1. Install CBRAIN and its neuro plugin so BrainPortal can load `BidsDataset`.
2. From BIDS Explorer, run `npm run build:cbrain`. To include BrainBrowser, set `BRAINBROWSER_SOURCE` as described in the [web prototype guide](../README.md).
3. Run `sh dist/cbrain-bids-explore/install.sh /absolute/path/to/BrainPortal` in the portal’s deployment environment and restart BrainPortal.
4. Sign in, open a BidsDataset Userfile, and select **Explore** in its viewer menu. Use BrainPortal’s existing sync action to stage the collection first.

The overlay uses BrainPortal’s existing login session and Userfile read permissions on the viewer page, branch listings, and selected-member reads. The routes also honor BrainPortal’s viewer and sync restrictions. All requests use the portal origin. Explore browses the staged ordinary directory. For a local provider, BrainPortal can also confirm the collection in place through its fast-local sync check. Listings are shallow, symlinks are skipped, member reads require the listed revision, and each response is bounded by the preview limit. Explore replies use `Cache-Control: private, no-store`. The portal’s existing sync action stays responsible for transfer from the data provider.

## Reproduce the loopback test

`ruby prototype/cbrain/cache.test.rb` exercises the collection reader independently. For the full browser test, work against a disposable loopback BrainPortal with the overlay installed and a writable `/data` directory for the private fixture provider. Run `node prototype/cbrain/fixture.mjs /empty/path/synthetic.bids` to write the same synthetic data used by the standalone browser and viewer tests. Make that folder available inside the portal and copy `seed.rake` into BrainPortal’s `lib/tasks`. From BrainPortal, run `BIDS_EXPLORER_FIXTURE=/path/to/synthetic.bids bundle exec rake bids_explore:seed` with the disposable portal’s `CBRAIN_ADMIN_PASSWORD` in its environment. The seed registers and stages the fixture, creates a private local data provider and two disposable test accounts, and prints the dataset ID.

Run `node prototype/cbrain/browser-smoke.mjs` with `CBRAIN_URL`, `CBRAIN_ENV_FILE` containing the disposable password, and `CBRAIN_DATASET_ID` set. It requires a Playwright Chromium installation. An external installation can be configured with `PLAYWRIGHT_MODULE` and `CHROMIUM_EXECUTABLE`. Set `CBRAIN_TEST_BRAINBROWSER=1` to check both renderers when you built with BrainBrowser. The browser test verifies signed-out and unauthorized access denial, exact revision reads, over-limit responses, inherited echo-time metadata, and the known values at the selected voxel in the Explore viewer.
