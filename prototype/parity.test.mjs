import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, stat, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { DatasetBrowser } from '../out/core/browser.js';
import { LocalDirectorySource } from '../out/sources/localDirectory.js';
import { LogicalDirectorySource } from '../out/sources/logicalDirectory.js';
import { loadLogicalInheritance } from '../out/sources/logicalInheritance.js';
import { folderProvider } from '../dist/bids-explorer-web/prototype/web/folder-provider.js';
import { WebDataset } from '../dist/bids-explorer-web/prototype/web/provider.js';
import { syntheticProvider } from '../dist/bids-explorer-web/prototype/web/synthetic.js';

const signal = new AbortController().signal;

async function materialize(provider, root, branch = '') {
  for (const member of (await provider.list(branch, signal)).members) {
    const fullPath = join(root, member.path);
    if (member.kind === 'directory') {
      await mkdir(fullPath, { recursive: true });
      await materialize(provider, root, member.path);
    } else {
      const bytes = await provider.read(member, 32 * 1024 * 1024, signal);
      await writeFile(fullPath, new Uint8Array(bytes));
    }
  }
}

async function folderFiles(root) {
  const files = [];
  for (const relative of await readdir(root, { recursive: true })) {
    const info = await stat(join(root, relative));
    if (!info.isFile()) continue;
    // Chromium and WebKit hand the provider file handles. Keep large pixel files
    // out of this metadata test's memory while allowing exact reads of sidecars.
    const file = {
      webkitRelativePath: basename(root) + '/' + relative.split(sep).join('/'),
      lastModified: info.mtimeMs,
      size: info.size,
      async arrayBuffer() {
        assert.match(relative, /\.(?:json|tsv)$/, 'Descriptions must only read metadata.');
        const bytes = await readFile(join(root, relative));
        return Uint8Array.from(bytes).buffer;
      },
    };
    files.push(file);
  }
  return files;
}

async function compare(root, targetPath) {
  const source = new LogicalDirectorySource(new LocalDirectorySource());
  const desktop = new DatasetBrowser(source);
  let local = desktop.register(await source.root(pathToFileURL(root).href));
  const dataset = new WebDataset(await folderProvider(await folderFiles(root), signal));
  let web = dataset.root;
  let branch = '';
  for (const part of targetPath.split('/')) {
    const localChildren = await desktop.children(local);
    const webChildren = await dataset.browser.children(web);
    const paths = (rows) => rows.map(({ relativePath, kind }) => [relativePath, kind]).sort();
    assert.deepEqual(paths(webChildren), paths(localChildren));
    assert.equal(dataset.browser.snapshot(web).coverage, desktop.snapshot(local).coverage);
    branch = branch ? branch + '/' + part : part;
    local = localChildren.find((entry) => entry.relativePath === branch);
    web = webChildren.find((entry) => entry.relativePath === branch);
    assert.ok(local && web, branch);
  }

  const expected = await loadLogicalInheritance(source, local, signal);
  const { result } = await dataset.inspect(dataset.member(web), signal);
  const inventory = (found) => found.sources.map(({ entry, level }) => [entry.relativePath, level]);
  const values = (found) =>
    found.fields.map(({ key, history }) => [key, history.map((item) => item.valueText)]);
  assert.equal(expected.status, 'resolved');
  assert.equal(result.status, expected.status);
  assert.equal(result.coverage, expected.coverage);
  assert.deepEqual(inventory(result), inventory(expected));
  assert.deepEqual(values(result), values(expected));
  return result;
}

test('desktop and web use identical fixture branches, metadata precedence, and nested boundaries', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bids-web-parity-'));
  const scan = 'sub-01/ses-01/func/sub-01_ses-01_task-rest_bold.nii';
  try {
    await materialize(syntheticProvider(), root);
    const initial = await compare(root, scan);
    assert.equal(initial.fields.find(({ key }) => key === 'EchoTime').history.length, 2);
    await writeFile(join(root, dirname(dirname(scan)), 'dataset_description.json'), '{}');
    const nested = await compare(root, scan);
    assert.deepEqual(
      nested.fields.map(({ key }) => key),
      ['EchoTime'],
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test(
  'desktop and web agree on the same public ds000114 fixture',
  {
    skip: !process.env.BIDS_WEB_DS000114,
  },
  async () => {
    const result = await compare(
      process.env.BIDS_WEB_DS000114,
      'sub-01/ses-test/func/sub-01_ses-test_task-overtwordrepetition_bold.nii.gz',
    );
    assert.equal(result.fields.find(({ key }) => key === 'RepetitionTime').value.valueText, '5.0');
  },
);

test('desktop and web agree on tree descriptions and explicit raw/derivative participant layout', async () => {
  const base = await mkdtemp(join(tmpdir(), 'bids-web-linked-'));
  const raw = join(base, 'raw');
  const linked = join(base, 'linked');
  const options = { participantColumn: 'label', sessionColumn: 'label' };
  try {
    await mkdir(raw);
    await mkdir(linked);
    await materialize(syntheticProvider(), raw);
    await materialize(syntheticProvider(true), linked);
    const [
      { loadTreeDescription },
      { participantDerivativeLayout, linkedDerivativeDatasets },
      { describeWebEntry },
    ] = await Promise.all([
      import('../out/sources/treeDescriptionLoader.js'),
      import('../out/core/participantData.js'),
      import('../dist/bids-explorer-web/prototype/web/descriptions.js'),
    ]);
    const source = new LogicalDirectorySource(new LocalDirectorySource());
    const root = await source.root(pathToFileURL(raw).href);
    const linkedRoot = await source.root(pathToFileURL(linked).href);
    const registered = [root, linkedRoot];
    const links = linkedDerivativeDatasets(root, registered, {
      [root.datasetUri]: [linkedRoot.datasetUri],
    });
    const dataset = new WebDataset(await folderProvider(await folderFiles(raw), signal), [
      await folderProvider(await folderFiles(linked), signal),
    ]);
    const desktop = new DatasetBrowser(source);
    desktop.register(root);
    async function entry(browser, starting, path) {
      let current = starting;
      for (const part of path.split('/').filter(Boolean)) {
        current = (await browser.children(current)).find(({ name }) => name === part);
        assert.ok(current, part);
      }
      return current;
    }
    const display = (description) => ({
      text: description.text,
      evidence: description.evidence.map(({ value, line, column, pointer }) => [
        value,
        line,
        column,
        pointer,
      ]),
    });
    for (const path of [
      '',
      'sub-01',
      'sub-01/ses-01',
      'sub-01/ses-01/func/sub-01_ses-01_task-rest_bold.nii',
      'derivatives/example',
    ]) {
      const local = await entry(desktop, root, path);
      const web = await entry(dataset.browser, dataset.root, path);
      // The desktop loader reads the entry's physical file URI while both keep the logical path.
      assert.deepEqual(
        display(await describeWebEntry(dataset, web, options, signal)),
        display(await loadTreeDescription(local, options, signal)),
      );
    }
    const localSubject = await entry(desktop, root, 'sub-01');
    const webSubject = await entry(dataset.browser, dataset.root, 'sub-01');
    const shape = (layout) => ({
      sessions: [...layout.sessions]
        .map(([key, rows]) => [key, rows.map(({ branch }) => branch.relativePath).sort()])
        .sort(),
      sessionless: layout.sessionless.map(({ branch }) => branch.relativePath),
      issues: layout.issues,
    });
    const localLayout = await participantDerivativeLayout(
      source,
      root,
      localSubject,
      signal,
      links.roots,
    );
    const webLayout = await dataset.layout(webSubject, signal);
    assert.deepEqual(shape(webLayout), shape(localLayout));
    assert.deepEqual([...webLayout.sessions.keys()].sort(), ['01', '02', '03']);
    assert.equal(webLayout.sessionless.length, 1);
    const external = webLayout.sessions.get('03')[0].branch;
    const scan = await entry(dataset.browser, external, 'anat/sub-01_ses-03_desc-linked_T1w.nii');
    const { result } = await dataset.inspect(dataset.member(scan), signal, scan.datasetUri);
    assert.equal(
      result.fields.find(({ key }) => key === 'Manufacturer').value.valueText,
      '"Linked scanner"',
    );
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
