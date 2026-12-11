import { readFile } from 'node:fs/promises';
import { expect, test, type FileChooser, type Locator, type Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { chooseOption, fixtureBytes, fixturePath, needsManualSave, sha256 } from './helpers';

const photo = 'bg/teapot-clutter.jpg';
const optimized = 'reference.webp';
const panel = (page: Page) => page.getByRole('tabpanel', { name: 'Compress image' });
const results = (page: Page) => panel(page).getByRole('list', { name: 'Compression results' });

async function openImages(page: Page, files: Parameters<FileChooser['setFiles']>[0]) {
  await page.goto('/tools/compress-image/');
  const pending = page.waitForEvent('filechooser');
  void pending.catch(() => {});
  await page.getByRole('button', { name: /Drop images here/ }).click();
  await (await pending).setFiles(files);
}

async function save(page: Page, control: Locator, activation: 'click' | 'enter' = 'click') {
  const pending = page.waitForEvent('download', { timeout: 30_000 });
  void pending.catch(() => {});
  if (activation === 'enter') await control.press('Enter');
  else await control.click();
  const download = await pending;
  return { name: download.suggestedFilename(), bytes: await readFile((await download.path())!) };
}

test('opens the empty tool with disabled options and supports format variants', async ({ page }) => {
  for (const [slug, format] of [['compress-image', 'original'], ['compress-jpg', 'jpeg'], ['compress-png', 'png']]) {
    await page.goto(`/tools/${slug}/`);
    await expect(panel(page).getByText('Add an image to use Compress image.', { exact: true })).toBeVisible();
    await expect(panel(page).getByRole('combobox', { name: 'Output format' })).toHaveAttribute('data-select-value', format);
    await expect(panel(page).getByRole('button', { name: 'Compress image', exact: true })).toBeDisabled();
    await expect(panel(page).getByRole('spinbutton', { name: 'Target size' })).toHaveCount(0);
  }
});

test('compresses a photo and compares the result at 100%', async ({ page }) => {
  const original = await sharp(fixturePath(photo)).jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer();
  await openImages(page, { name: 'teapot-high-quality.jpg', mimeType: 'image/jpeg', buffer: original });
  await panel(page).getByRole('button', { name: 'Compress image', exact: true }).click();
  await expect(results(page)).toContainText(/→.*% saved/);
  const output = await save(page, results(page).getByRole('link', { name: /Download/ }));
  expect(output.bytes.length).toBeLessThan(original.length);
  await results(page).getByRole('button', { name: /Compare/ }).click();
  await expect(panel(page).getByRole('slider', { name: 'Before and after split' })).toBeVisible();
  await panel(page).getByRole('button', { name: '100%', exact: true }).click();
  await expect(panel(page).getByRole('button', { name: '100%', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const viewport = panel(page).getByRole('region', { name: 'Compression comparison' });
  await expect.poll(() => viewport.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
});

test('hits a target size and reports when a smaller target is impossible', async ({ page }) => {
  await openImages(page, fixturePath(photo));
  const compress = panel(page).getByRole('button', { name: 'Compress image', exact: true });
  await expect(compress).toBeEnabled();
  await chooseOption(panel(page).getByRole('combobox', { name: 'Compression mode' }), 'target');
  const target = panel(page).getByRole('spinbutton', { name: 'Target size' });
  await target.fill('40');
  await compress.click();
  const output = await save(page, results(page).getByRole('link', { name: /Download/ }));
  expect(output.bytes.length).toBeLessThanOrEqual(40_000);
  await target.fill('0.001');
  await expect(results(page)).toHaveCount(0);
  await compress.click();
  await expect(results(page)).toContainText('Target size could not be reached.');
  const smallest = await save(page, results(page).getByRole('link', { name: /Download/ }));
  expect(smallest.bytes.length).toBeGreaterThan(1);
});

test('compresses the whole batch, reports total savings, and downloads a ZIP', async ({ page }) => {
  test.setTimeout(60_000);
  await openImages(page, [photo, 'transparent.png'].map(fixturePath));
  const tool = panel(page);
  await tool.getByRole('button', { name: 'Compress images', exact: true }).click();
  await expect(results(page).getByRole('listitem')).toHaveCount(2);
  await expect(tool.getByText(/Total saved/)).toBeVisible();
  let saveZip = tool.getByRole('button', { name: 'Download all' });
  const manualSave = needsManualSave();
  if (manualSave) {
    await saveZip.click();
    saveZip = tool.getByRole('link', { name: 'Save to device', exact: true });
    await expect(saveZip).toHaveAttribute('download', 'compressed-images.zip');
  }
  // The emulated iPhone's pointer click can focus this link without downloading the ZIP.
  const { name, bytes } = await save(page, saveZip, manualSave ? 'enter' : 'click');
  expect(name).toBe('compressed-images.zip');
  expect(Object.keys(unzipSync(bytes))).toEqual(['teapot-clutter.jpg', 'transparent.png']);
});

for (const name of [optimized, 'optimized-transparent.png']) {
  test(`keeps the original bytes when ${name} is already optimized`, async ({ page }) => {
    await openImages(page, fixturePath(name));
    await panel(page).getByRole('button', { name: 'Compress image', exact: true }).click();
    await expect(results(page)).toContainText('Already optimized');
    const output = await save(page, results(page).getByRole('link', { name: /Download/ }));
    expect(sha256(output.bytes)).toBe(sha256(await fixtureBytes(name)));
  });
}

test('Max dimensions above the input preserve its dimensions and still produce a download', async ({ page }) => {
  await openImages(page, fixturePath(optimized));
  const tool = panel(page);
  await tool.getByRole('checkbox', { name: 'Max dimensions' }).check();
  await tool.getByRole('spinbutton', { name: 'Maximum width' }).fill('200');
  await tool.getByRole('spinbutton', { name: 'Maximum height' }).fill('200');
  await tool.getByRole('button', { name: 'Compress image', exact: true }).click();
  await expect(results(page)).toContainText(/WebP baseline.*→.*% saved/);
  await expect(results(page)).toContainText('Larger than the original upload (158 B)');
  const output = await save(page, results(page).getByRole('link', { name: /Download/ }));
  expect(await sharp(output.bytes).metadata()).toMatchObject({ format: 'webp', width: 96, height: 64 });
  expect(output.bytes.length).toBeGreaterThan((await fixtureBytes(optimized)).length);
});

test('changing a setting cancels compression and allows a new run', async ({ page }) => {
  await openImages(page, fixturePath(photo));
  const tool = panel(page);
  const compress = tool.getByRole('button', { name: 'Compress image', exact: true });
  await expect(compress).toBeEnabled();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/workers/image.worker.js', async route => {
    await held;
    await route.continue().catch(() => {});
  }, { times: 1 });
  try {
    await compress.click();
    await expect(tool.getByRole('progressbar', { name: 'Compression progress' })).toBeVisible();
    await chooseOption(tool.getByRole('combobox', { name: 'Quality preset' }), 'smaller');
    await expect(compress).toBeEnabled();
    await expect(results(page)).toHaveCount(0);
  } finally {
    release();
  }
  await compress.click();
  await expect(results(page)).toContainText(/% saved/);
});
