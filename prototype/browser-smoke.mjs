import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const url = process.env.BIDS_WEB_URL ?? 'http://127.0.0.1:4317/prototype/web/';
const screenshots = process.env.BIDS_WEB_SCREENSHOTS;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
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

  await page.getByText('sub-01', { exact: true }).click();
  await page.getByText('ses-01', { exact: true }).click();
  await page.getByText('func', { exact: true }).click();
  await page.getByRole('button', { name: /bold\.nii/ }).click();

  for (const backend of ['NiiVue', 'BrainBrowser']) {
    await page.getByLabel('Viewer').selectOption(backend);
    await page.getByText(`${backend} ready.`, { exact: true }).waitFor({ timeout: 15_000 });
    assert.match(await page.getByRole('row', { name: /EchoTime/ }).textContent(), /0\.031.*0\.028/);
    const viewer = page.frameLocator('iframe');
    assert.equal(await viewer.locator('canvas').count(), backend === 'BrainBrowser' ? 3 : 1);
    await viewer.getByRole('slider').press('ArrowRight');
    assert.equal(await viewer.locator('output').textContent(), '2 / 8');
    if (screenshots) await page.screenshot({ path: resolve(screenshots, `${backend}.png`) });
  }

  const frame = page.frameLocator('iframe');
  await page.setViewportSize({ width: 390, height: 900 });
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
    { timeout: 3_000 },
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
  await page.getByText('sub-01', { exact: true }).click();
  await page.getByText('ses-01', { exact: true }).click();
  await page.getByText('func', { exact: true }).click();
  await page.getByRole('button', { name: /bold\.nii/ }).click();
  await page.locator('aside[data-pending="yes"]').waitFor();
  await page.getByText('anat', { exact: true }).click();
  await page.getByRole('button', { name: /T1w\.nii/ }).click();
  await page.locator('aside[data-cancelled="yes"][data-selection$="_T1w.nii"]').waitFor();
  await page.getByText('BrainBrowser ready.', { exact: true }).waitFor({ timeout: 15_000 });
  assert.equal(await frame.getByRole('slider').count(), 0);
  assert.match(
    await page.getByRole('row', { name: /MagneticFieldStrength/ }).textContent(),
    /T1w\.json/,
  );
  assert.deepEqual(errors, []);
  console.log(
    `Chromium ${browser.version()}: both viewers, metadata, frames, resizing and provider replacement passed.`,
  );
} finally {
  await browser.close();
}
