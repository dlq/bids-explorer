import { createHash } from 'node:crypto';
import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = new URL('../', import.meta.url);
const output = new URL('dist/bids-explorer-web/', root);
const brainSource = process.env.BRAINBROWSER_SOURCE;
const expectedHash = '90dda74896009eb61db0b2aa333117066d4ef637e6eb411e081bb5b9241c17b8';
let brainBundle;
if (brainSource) {
  brainBundle = resolve(brainSource, 'build/brainbrowser-2.5.6/brainbrowser.volume-viewer.min.js');
  const hash = createHash('sha256')
    .update(await readFile(brainBundle))
    .digest('hex');
  if (hash !== expectedHash)
    throw new Error('BrainBrowser bundle does not match the pinned build.');
}

for (const path of [
  'prototype/web/',
  'src/core/',
  'src/webview/',
  'src/test/',
  'prototype/vendor/',
])
  await mkdir(new URL(path, output), { recursive: true });

async function stage(source, destination = source) {
  await copyFile(new URL(source, root), new URL(destination, output));
}

for (const name of [
  'bids-explorer',
  'cbrain',
  'brainbrowser',
  'folder-provider',
  'demo',
  'niivue',
  'provider',
  'synthetic',
  'viewer',
  'descriptions',
])
  await stage(`out/browser/prototype/prototype/web/${name}.js`, `prototype/web/${name}.js`);
for (const name of [
  'acquisitions',
  'archive',
  'browser',
  'descriptionQueue',
  'logicalLayout',
  'participantData',
  'resources',
  'directory',
  'entities',
  'fieldmapRelationships',
  'inheritance',
  'metadata',
  'metadataInventory',
  'treeDescriptions',
  'tables',
  'yieldTask',
])
  await stage(`out/browser/prototype/src/core/${name}.js`, `src/core/${name}.js`);
for (const name of ['voxelSignal', 'viewerState', 'niivueNavigation'])
  await stage(`out/browser/prototype/src/webview/${name}.js`, `src/webview/${name}.js`);
await stage('out/browser/prototype/src/test/viewerFixture.js', 'src/test/viewerFixture.js');
for (const name of ['index.html', 'viewer.html', 'explorer.css', 'viewer.css', 'demo.css'])
  await stage(`prototype/web/${name}`);

await cp(new URL('prototype/icons/', root), new URL('prototype/web/icons/', output), {
  recursive: true,
});
await stage('media/icons/imaging-light.svg', 'prototype/web/icons/imaging.svg');

await writeFile(new URL('package.json', output), '{"type":"module"}\n');
await stage('LICENSE');

const vendor = new URL('prototype/vendor/', output);
await stage('node_modules/@niivue/niivue/dist/index.js', 'prototype/vendor/niivue.js');
await stage('THIRD_PARTY_NOTICES.txt', 'prototype/vendor/THIRD_PARTY_NOTICES.txt');
if (brainBundle) {
  await copyFile(resolve(brainSource, 'LICENSE'), new URL('BrainBrowser-LICENSE.txt', vendor));
  await copyFile(brainBundle, new URL('brainbrowser.js', vendor));
} else {
  await rm(new URL('brainbrowser.js', vendor), { force: true });
  await rm(new URL('BrainBrowser-LICENSE.txt', vendor), { force: true });
  console.log('Set BRAINBROWSER_SOURCE to enable BrainBrowser. NiiVue is available.');
}
