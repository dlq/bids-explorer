import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = new URL(process.env.CBRAIN_URL ?? 'http://127.0.0.1:4318');
if (!['127.0.0.1', 'localhost'].includes(base.hostname))
  throw new Error('This test signs in only to a local BrainPortal.');
const password = (await readFile(process.env.CBRAIN_ENV_FILE, 'utf8'))
  .split('\n')
  .find((line) => line.startsWith('CBRAIN_ADMIN_PASSWORD='))
  ?.slice('CBRAIN_ADMIN_PASSWORD='.length);
const dataset = process.env.CBRAIN_DATASET_ID;
assert.ok(
  password && /^\d+$/.test(dataset ?? ''),
  'Provide the disposable portal credentials and fixture ID.',
);
const basePath = `/userfiles/${dataset}/bids-explore`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  async function login(account) {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1050 } });
    await page.goto(new URL('/login', base).href);
    await page.locator('#login').fill(account);
    await page.locator('#password').fill(password);
    await Promise.all([
      page.waitForURL((url) => !url.pathname.match(/^\/(login|session)$/)),
      page.locator('form:has(#login) input[type="submit"]').click(),
    ]);
    return page;
  }

  const anonymous = await browser.newContext();
  const page = await login('bidsexploretester');
  const denied = await login('bidsexploredenied');
  for (const suffix of ['', '/branch', '/member?member_id=dataset_description.json&limit=64']) {
    const url = new URL(basePath + suffix, base).href;
    const signedOut = await anonymous.request.get(url, { maxRedirects: 0 });
    assert.ok([302, 401, 403].includes(signedOut.status()), 'Anonymous request was denied');
    assert.equal((await denied.request.get(url, { maxRedirects: 0 })).status(), 404);
  }

  const branch = await page.request.get(new URL(basePath + '/branch', base).href);
  assert.equal(branch.status(), 200, await branch.text());
  assert.match(branch.headers()['cache-control'], /no-store/);
  const listing = await branch.json();
  assert.equal(listing.coverage, 'complete');
  const marker = listing.members.find((row) => row.path === 'dataset_description.json');
  assert.ok(marker?.revision);
  const selected = new URL(basePath + '/member', base);
  selected.search = new URLSearchParams({
    member_id: marker.id,
    revision: marker.revision,
    limit: '4096',
  });
  const bytes = await page.request.get(selected.href);
  assert.equal(bytes.status(), 200);
  assert.equal(bytes.headers()['content-type'], 'application/octet-stream');
  assert.equal(JSON.parse(await bytes.text()).Name, 'Synthetic study');
  selected.searchParams.set('limit', '1');
  assert.equal((await page.request.get(selected.href)).status(), 413);
  selected.searchParams.set('limit', '4096');
  selected.searchParams.set('revision', 'stale');
  assert.equal((await page.request.get(selected.href)).status(), 409);

  await page.goto(new URL(`/userfiles/${dataset}?viewer=file_collection`, base).href);
  const chosen = page.locator('#viewer_chosen');
  if (await chosen.isVisible()) {
    await chosen.locator('.chosen-single').click();
    await chosen.locator('.chosen-results li').getByText('Explore', { exact: true }).click();
  } else {
    await page.locator('select#viewer').selectOption({ label: 'Explore' });
  }
  await page.locator('iframe[title="Explore BIDS dataset"]').scrollIntoViewIfNeeded();
  const explorer = page.frameLocator('iframe[title="Explore BIDS dataset"]');
  const row = (path) => explorer.locator(`[data-path="${path}"]`);
  const folder = 'sub-01/ses-01/func';
  const scan = folder + '/sub-01_ses-01_task-rest_bold.nii';
  await row('sub-01').click();
  await row('sub-01/ses-01').click();
  await row(folder).click();
  await explorer.locator(`[data-acquisition="${scan}"]`).click();
  await row(scan).click();
  await explorer.getByText('NiiVue ready.', { exact: true }).waitFor();
  const echo = explorer.getByRole('row', { name: /EchoTime/ });
  assert.match(await echo.textContent(), /0\.031.*0\.028/);
  const backends =
    process.env.CBRAIN_TEST_BRAINBROWSER === '1' ? ['BrainBrowser', 'NiiVue'] : ['NiiVue'];
  for (const backend of backends) {
    await explorer.getByLabel('Viewer').selectOption(backend);
    await explorer.getByText(`${backend} ready.`, { exact: true }).waitFor();
    const viewer = explorer.frameLocator(`iframe[title="${backend} scan viewer"]`);
    await viewer.locator('#space').selectOption('voxel');
    for (const [axis, value] of Object.entries({ x: 9, y: 17, z: 8 }))
      await viewer.locator(`input[name="${axis}"]`).fill(String(value));
    await viewer.getByRole('button', { name: 'Go', exact: true }).click();
    await viewer.getByText('Physical -14, -7.5, -12 mm', { exact: true }).waitFor();
    await viewer.getByText('Value 87', { exact: true }).waitFor();
    await viewer.getByRole('slider').press('End');
    await viewer.getByText('Value 115', { exact: true }).waitFor();
    await viewer.locator('#signal').waitFor();
  }
  if (process.env.CBRAIN_SCREENSHOT) await page.screenshot({ path: process.env.CBRAIN_SCREENSHOT });
  console.log(
    'BrainPortal Explore passed: session authorization, bounded revisioned reads, inheritance, and known-value rendering.',
  );
} finally {
  await browser.close();
}
