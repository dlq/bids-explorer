import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const engine = process.env.BIDS_WEB_ENGINE === 'webkit' ? webkit : chromium;
const url = process.env.BIDS_WEB_URL ?? 'http://127.0.0.1:4317/prototype/web/';
const screenshots = process.env.BIDS_WEB_SCREENSHOTS;
const browser = await engine.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: engine === chromium ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto(url);
  assert.match(await page.title(), /BIDS Explorer/);
  const row = (path) => page.locator(`[data-path="${path}"]`);

  const acquisition = (path) => page.locator(`[data-acquisition="${path}"]`);
  const openScan = async (path) => {
    await acquisition(path).click();
    await row(path).click();
  };

  await row('sub-01').click();
  await row('sub-01/ses-01').click();
  await row('sub-01/ses-01/func').click();
  await openScan('sub-01/ses-01/func/sub-01_ses-01_task-rest_bold.nii');
  await acquisition('sub-01/ses-01/func/sub-01_ses-01_task-rest_bold.nii')
    .getByText('rest', { exact: true })
    .waitFor();

  for (const backend of ['NiiVue', 'BrainBrowser']) {
    await page.getByLabel('Viewer').selectOption(backend);
    await page.getByText(`${backend} ready.`, { exact: true }).waitFor({ timeout: 15_000 });
    assert.match(await page.getByRole('row', { name: /EchoTime/ }).textContent(), /0\.031.*0\.028/);
    const viewer = page.frameLocator('iframe');
    assert.equal(await viewer.locator('canvas').count(), backend === 'BrainBrowser' ? 3 : 1);
    await viewer.getByRole('slider').press('ArrowRight');
    assert.equal(await viewer.locator('output').textContent(), '2 / 8');
    await viewer.getByRole('button', { name: 'Play', exact: true }).click();
    await viewer.getByText('3 / 8', { exact: true }).waitFor();
    await viewer.getByRole('button', { name: 'Pause', exact: true }).click();
    assert.equal(await viewer.getByRole('button', { name: 'Play', exact: true }).isVisible(), true);
    const goTo = async (space, point) => {
      await viewer.locator('#space').selectOption(space);
      for (const [i, axis] of ['x', 'y', 'z'].entries())
        await viewer.locator(`input[name="${axis}"]`).fill(String(point[i]));
      await viewer.getByRole('button', { name: 'Go', exact: true }).click();
    };
    await goTo('voxel', [9, 17, 8]);
    await viewer.getByText('Voxel 9, 17, 8', { exact: true }).waitFor();
    await viewer.getByText('Physical -14, -7.5, -12 mm', { exact: true }).waitFor();
    await viewer.getByRole('slider').press('Home');
    await viewer.getByText('Value 87', { exact: true }).waitFor();
    await viewer.locator('#signal').waitFor();
    const trace = (await viewer.locator('#signal-path').getAttribute('d')).split(' ');
    assert.equal(trace.filter((part) => /^[ML]/.test(part)).length, 8);
    assert.equal(trace.at(0), 'M5');
    assert.equal(trace.at(-1), '5');
    assert.equal(await viewer.locator('#signal-cursor').getAttribute('x1'), '5');
    await viewer.getByRole('slider').press('End');
    await viewer.getByText('Value 115', { exact: true }).waitFor();
    assert.equal(await viewer.locator('#signal-cursor').getAttribute('x1'), '445');
    await goTo('physical', [-12, -5, -9]);
    await viewer.getByText('Voxel 10, 18, 9', { exact: true }).waitFor();
    await viewer.getByText('Value 121', { exact: true }).waitFor();
    await goTo('voxel', [32, 0, 0]);
    await viewer.getByText('That position is outside the image.', { exact: true }).waitFor();
    await goTo('voxel', [9, 17, 8]);
    if (backend === 'BrainBrowser') {
      const canvas = viewer.locator('canvas').first();
      const bounds = await canvas.boundingBox();
      await canvas.click({ position: { x: bounds.width * 0.58, y: bounds.height * 0.55 } });
      await viewer.getByText('Voxel 9, 17, 8', { exact: true }).waitFor({ state: 'hidden' });
      await goTo('voxel', [9, 17, 8]);
      await viewer.getByText('Voxel 9, 17, 8', { exact: true }).waitFor();
    }
    await viewer.locator('#signal').waitFor();
    if (screenshots) await page.screenshot({ path: resolve(screenshots, `${backend}.png`) });
  }

  const frame = page.frameLocator('iframe');
  await page.setViewportSize({ width: 390, height: 900 });
  await page.locator('iframe').scrollIntoViewIfNeeded();
  const viewerFrame = await page.locator('iframe').elementHandle();
  const viewerDocument = await viewerFrame.contentFrame();
  await viewerDocument.waitForFunction(
    () => {
      const surfaces = [...document.querySelectorAll('canvas')];
      return (
        surfaces.length === 3 &&
        surfaces.every((surface) => {
          const bounds = surface.getBoundingClientRect();
          return bounds.right <= document.documentElement.clientWidth && bounds.bottom <= 270;
        })
      );
    },
    undefined,
    { timeout: 10_000 },
  );
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.equal(
    await frame.locator('html').evaluate((html) => html.scrollWidth === html.clientWidth),
    true,
  );
  assert.equal(await frame.getByRole('slider').isVisible(), true);
  if (screenshots)
    await page.screenshot({ path: resolve(screenshots, 'mobile.png'), fullPage: true });

  // Swap the provider in a host that compresses returned scans and delays one request.
  await page.evaluate(async () => {
    const { syntheticProvider } = await import(new URL('./synthetic.js', location.href).href);
    const original = syntheticProvider();
    const explorer = document.querySelector('bids-explorer');
    const host = document.createElement('aside');
    document.body.append(host);
    host.append(explorer);
    explorer.addEventListener('bids-selection-change', (event) => {
      host.dataset.selection = event.detail.path;
    });
    explorer.provider = {
      ...original,
      name: 'Alternate provider',
      async read(member, maxBytes, signal) {
        const bytes = await original.read(member, maxBytes, signal);
        if (member.path.endsWith('_bold.nii')) {
          host.dataset.pending = 'yes';
          await new Promise((_, reject) => {
            signal.addEventListener(
              'abort',
              () => {
                host.dataset.cancelled = 'yes';
                reject(signal.reason);
              },
              { once: true },
            );
          });
        }
        if (!member.path.endsWith('.nii')) return bytes;
        const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
        return new Response(stream).arrayBuffer();
      },
    };
  });
  await page.getByText('Alternate provider').waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
  await row('sub-01').click();
  await row('sub-01/ses-01').click();
  await row('sub-01/ses-01/func').click();
  await openScan('sub-01/ses-01/func/sub-01_ses-01_task-rest_bold.nii');
  await page.locator('aside[data-pending="yes"]').waitFor();
  await row('sub-01/ses-01/anat').click();
  await openScan('sub-01/ses-01/anat/sub-01_ses-01_T1w.nii');
  await page.locator('aside[data-cancelled="yes"][data-selection$="_T1w.nii"]').waitFor();
  await page.getByText('BrainBrowser ready.', { exact: true }).waitFor({ timeout: 15_000 });
  assert.equal(await frame.getByRole('slider').count(), 0);
  assert.match(
    await page.getByRole('row', { name: /MagneticFieldStrength/ }).textContent(),
    /T1w\.json/,
  );
  if (process.env.BIDS_WEB_DS000114) {
    await page.goto(url);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('#dataset-folder').setInputFiles(process.env.BIDS_WEB_DS000114);
    await row('participants.tsv').click();
    assert.match(await page.locator('#viewer thead').textContent(), /participant_id/);
    assert.match(await row('sub-01').textContent(), /01.*Participant/);
    await row('sub-01').click();
    await row('sub-01/ses-test').click();
    assert.match(await row('sub-01/ses-test/func').textContent(), /Functional/);
    await row('sub-01/ses-test/func').click();
    const scan = 'sub-01/ses-test/func/sub-01_ses-test_task-overtwordrepetition_bold.nii.gz';
    assert.match(await acquisition(scan).textContent(), /BOLD.*NIfTI image/);
    await acquisition(scan).click();
    await page.locator(`[data-metadata-for="${scan}"]`).click();
    assert.match(await page.getByRole('row', { name: /RepetitionTime/ }).textContent(), /5\.0/);
    assert.equal(await page.locator('iframe').count(), 0);
    await row(scan).click();
    for (const backend of ['NiiVue', 'BrainBrowser']) {
      await page.getByLabel('Viewer').selectOption(backend);
      await page.getByText(`${backend} ready.`, { exact: true }).waitFor({ timeout: 25_000 });
      assert.match(
        await page.getByRole('row', { name: /RepetitionTime/ }).textContent(),
        /5\.0.*task-overtwordrepetition_bold\.json/,
      );
      assert.equal(await frame.getByRole('slider').isVisible(), true);
      if (screenshots)
        await page.screenshot({ path: resolve(screenshots, `ds000114-${backend}.png`) });
    }
    await row('sub-01/ses-test/anat').click();
    const anatomy = 'sub-01/ses-test/anat/sub-01_ses-test_T1w.nii.gz';
    await openScan(anatomy);
    for (const backend of ['NiiVue', 'BrainBrowser']) {
      await page.getByLabel('Viewer').selectOption(backend);
      await page.getByText(`${backend} ready.`, { exact: true }).waitFor({ timeout: 25_000 });
      assert.equal(await frame.locator('canvas').count(), backend === 'BrainBrowser' ? 3 : 1);
      const icon = row(anatomy).locator('img');
      assert.equal(await icon.evaluate((image) => image.complete && image.naturalWidth > 0), true);
      if (screenshots)
        await page.screenshot({ path: resolve(screenshots, `ds000114-T1w-${backend}.png`) });
    }
    console.log(
      'OpenNeuro ds000114: folder browsing, participants preview, inherited TR and both viewers passed.',
    );
  }
  await page.getByRole('button', { name: 'Use synthetic study' }).click();
  await row('sub-01').getByText('Pilot participant', { exact: true }).waitFor();
  await row('sub-01').click();
  const session = row('sub-01/ses-01');
  await session.getByText('Baseline visit', { exact: true }).waitFor();
  await session.click();
  await session.locator('..').locator('summary[data-derivatives]').click();
  const linked = session.locator('..').locator('[data-pipeline^="Linked pipeline"]');
  await linked.click();
  const scanPath = 'sub-01/ses-01/anat/sub-01_ses-01_desc-linked_T1w.nii';
  await linked.locator('..').locator('[data-path="sub-01/ses-01/anat"]').click();
  await openScan(scanPath);
  await page
    .getByRole('row', { name: /Manufacturer/ })
    .filter({ hasText: 'Linked scanner' })
    .waitFor();
  await page.getByText('BrainBrowser ready.', { exact: true }).waitFor();
  await page.locator('[data-path="derivatives/example/sub-01/ses-02"]').waitFor();
  await page.locator('[data-path="sub-01/ses-03"]').waitFor();
  await page.getByText('Derivatives without a session', { exact: true }).waitFor();
  if (screenshots) await page.screenshot({ path: resolve(screenshots, 'linked-participant.png') });
  await page.getByRole('button', { name: 'Refresh dataset' }).click();
  assert.equal(await page.locator('iframe').count(), 0);
  await row('sub-01').waitFor();
  assert.equal(await row('sub-01').evaluate((summary) => summary.parentElement.open), false);
  assert.deepEqual(errors, []);
  console.log(
    `${engine.name()} ${browser.version()}: both viewers, metadata, frames, resizing and provider replacement passed.`,
  );
} finally {
  await browser.close();
}
