import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { posix, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const policy = JSON.parse(
  await readFile(new URL('../module-boundaries.json', import.meta.url), 'utf8'),
);
const shared = new Set([
  ...policy.sharedBids.map((name) => `src/core/${name}.ts`),
  ...policy.sharedViewer.map((name) => `src/webview/${name}.ts`),
]);

function dependencies(text) {
  const source = ts.createSourceFile('module.ts', text, ts.ScriptTarget.Latest, true);
  const result = [];
  const add = (node, runtime) =>
    result.push({
      specifier: node && ts.isStringLiteralLike(node) ? node.text : undefined,
      runtime,
    });
  const namedTypes = (node) =>
    node && ts.isNamedImports(node) && node.elements.every((item) => item.isTypeOnly);
  function visit(node) {
    if (ts.isImportDeclaration(node))
      add(
        node.moduleSpecifier,
        !node.importClause ||
          (!node.importClause.isTypeOnly &&
            (!!node.importClause.name || !namedTypes(node.importClause.namedBindings))),
      );
    if (ts.isExportDeclaration(node) && node.moduleSpecifier)
      add(
        node.moduleSpecifier,
        !node.isTypeOnly &&
          (!node.exportClause ||
            !ts.isNamedExports(node.exportClause) ||
            !node.exportClause.elements.every((item) => item.isTypeOnly)),
      );
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
      add(node.moduleReference.expression, !node.isTypeOnly);
    if (ts.isImportTypeNode(node))
      add(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined, false);
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === 'require'))
    )
      add(node.arguments[0], true);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return result;
}

function violations(files) {
  const errors = [];
  function resolve(from, specifier) {
    const stem = posix.normalize(posix.join(posix.dirname(from), specifier)).replace(/\.js$/, '');
    return [stem + '.ts', stem + '.d.ts', stem + '/index.ts'].find((name) => files.has(name));
  }
  const edges = new Map();
  for (const [from, text] of files) {
    const imports = dependencies(text);
    edges.set(
      from,
      imports.map((edge) => ({
        ...edge,
        target: edge.specifier?.startsWith('.') ? resolve(from, edge.specifier) : undefined,
      })),
    );
    for (const { specifier, runtime, target } of edges.get(from)) {
      const reject = (reason) =>
        errors.push(`${from}: ${reason} (${specifier ?? 'computed import'})`);
      if (!specifier) {
        reject('Imports must have statically checked module names');
        continue;
      }
      if (specifier.startsWith('.') && !target) {
        reject('Unresolved first-party dependency');
        continue;
      }
      if (
        target?.startsWith('src/test/') &&
        !(from === 'prototype/web/synthetic.ts' && target === 'src/test/viewerFixture.ts')
      )
        reject('Production code cannot depend on tests');
      if (from.startsWith('src/') && target?.startsWith('prototype/'))
        reject('Extension code cannot depend on component or portal adapters');
      if (from.startsWith('src/core/') && target && !target.startsWith('src/core/'))
        reject('Core models cannot depend on host or UI layers');
      if (
        from.startsWith('src/sources/') &&
        (specifier === 'vscode' || (target && !/^src\/(core|sources)\//.test(target)))
      )
        reject('Source readers cannot depend on UI or activation');
      if (
        from.startsWith('src/ui/') &&
        (target === 'src/extension.ts' || (runtime && target?.startsWith('src/webview/')))
      )
        reject('Native UI cannot import activation or execute webview clients');
      if (
        shared.has(from) &&
        target &&
        !shared.has(target) &&
        !(target.endsWith('.d.ts') && target.startsWith('src/core/'))
      )
        reject('Shared modules cannot reach unapproved host modules');
      if (
        from.startsWith('prototype/web/') &&
        target?.startsWith('src/') &&
        !shared.has(target) &&
        !target.endsWith('.d.ts') &&
        !(from === 'prototype/web/synthetic.ts' && target === 'src/test/viewerFixture.ts')
      )
        reject('Component must use declared shared entry points');
      if (runtime && target?.endsWith('.d.ts'))
        reject('Declarations cannot be runtime dependencies');
    }
  }
  // Follow type and runtime edges: an apparently portable helper must not hide a host dependency.
  const browser = [...files.keys()].filter(
    (name) => shared.has(name) || /^(src\/webview|prototype\/web)\//.test(name),
  );
  const seen = new Set();
  while (browser.length) {
    const from = browser.pop();
    if (seen.has(from)) continue;
    seen.add(from);
    for (const { specifier, runtime, target } of edges.get(from) ?? []) {
      if (target) browser.push(target);
      else if (
        specifier &&
        !specifier.startsWith('.') &&
        !(
          specifier === '@niivue/niivue' &&
          (from === 'prototype/web/niivue.ts' ||
            from === 'src/webview/niftiClient.ts' ||
            (from === 'src/webview/niivueNavigation.ts' && !runtime))
        )
      )
        errors.push(`${from}: Browser/shared dependency cannot import ${specifier}`);
    }
  }
  return errors;
}

test('production imports preserve shared, host, UI and component boundaries', async () => {
  const root = new URL('../', import.meta.url);
  const files = new Map();
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
      if (entry.isDirectory()) {
        if (entry.name !== 'test') await walk(url);
      } else if (entry.name.endsWith('.ts'))
        files.set(
          relative(fileURLToPath(root), fileURLToPath(url)).split(sep).join('/'),
          await readFile(url, 'utf8'),
        );
    }
  }
  await walk(new URL('src/', root));
  await walk(new URL('prototype/web/', root));
  for (const entry of shared)
    assert.ok(files.has(entry), `Missing declared shared module: ${entry}`);
  // The explicit demo-fixture exception is checked like any other dependency.
  files.set(
    'src/test/viewerFixture.ts',
    await readFile(new URL('src/test/viewerFixture.ts', root), 'utf8'),
  );
  assert.deepEqual(violations(files), []);
});

test('boundary checking follows re-exports, type imports, require, dynamic imports and hidden dependencies', () => {
  const cases = [
    ['src/core/entities.ts', "export * from '../sources/reader.js'", 'src/sources/reader.ts'],
    ['src/core/entities.ts', "import type { X } from 'node:fs'"],
    ['src/core/entities.ts', "type X = import('vscode').Uri"],
    ['src/core/entities.ts', "import X = require('node:fs')"],
    ['src/core/entities.ts', "const X = require('fs')"],
    ['src/core/entities.ts', "void import('vscode')"],
    ['src/core/entities.ts', 'void import(moduleName)'],
    [
      'src/core/entities.ts',
      "import { read } from './host.js'",
      'src/core/host.ts',
      "import 'node:fs'",
    ],
    ['src/ui/view.ts', "import '../webview/client.js'", 'src/webview/client.ts'],
    ['src/sources/reader.ts', "import '../ui/view.js'", 'src/ui/view.ts'],
    ['src/extension.ts', "import '../prototype/web/viewer.js'", 'prototype/web/viewer.ts'],
    ['prototype/web/provider.ts', "import '../../src/sources/reader.js'", 'src/sources/reader.ts'],
    ['src/core/private.ts', "import '../test/fixture.js'", 'src/test/fixture.ts'],
    ['src/core/entities.ts', "import './missing.js'"],
    ['src/core/entities.ts', "import './sourceRevision.js'", 'src/core/sourceRevision.d.ts'],
  ];
  for (const [from, text, target, other = ''] of cases) {
    const files = new Map([[from, text]]);
    if (target) files.set(target, other);
    assert.ok(violations(files).length, `${from}: ${text}`);
  }
  const allowed = new Map([
    ['src/webview/niivueNavigation.ts', "import type { Niivue } from '@niivue/niivue'"],
    [
      'src/core/entities.ts',
      "import { type Revision } from './sourceRevision.js'; export { type Revision } from './sourceRevision.js'",
    ],
    ['src/core/sourceRevision.d.ts', 'export interface Revision {}'],
    ['src/ui/view.ts', "import type { Control } from '../webview/types.js'"],
    ['src/webview/types.d.ts', 'export interface Control {}'],
  ]);
  assert.deepEqual(violations(allowed), []);
});
