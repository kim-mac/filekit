import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { chooseOption,
  setImageOutput, downloadResult, fileRow, fixturePath, imageFileAction, outputFormat, openImageWorkspace, pick, sendFiles, sha256,
  status, toolTab, waitForImage,
} from './helpers';

test('intake through picker, drop, and paste isolates corrupt and unsupported files', async ({ page, isMobile }) => {
  await openImageWorkspace(page);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    isMobile ? page.getByRole('button', { name: /Drop images here/ }).tap() : page.keyboard.press('Control+o'),
  ]);
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles(['oriented.jpg', 'reference.heic', 'broken.jpg'].map(fixturePath));
  await sendFiles(page, 'drop', ['reference.avif', 'unsupported.txt']);
  await sendFiles(page, 'paste', ['animated.gif', 'reference.webp', 'transparent.png']);

  await expect(toolTab(page, 'Image to text')).toHaveAttribute('aria-selected', 'true');
  await waitForImage(page, 'animated.gif');
  await fileRow(page, 'oriented.jpg').locator('.select-file').click();
  await waitForImage(page, 'oriented.jpg');
  await expect(page.locator('.preview-dimensions')).toHaveText('64 × 96 px');
  await expect(fileRow(page, 'broken.jpg')).toContainText('could not be decoded');
  await expect(fileRow(page, 'unsupported.txt')).toContainText('Unsupported image');
  for (const name of ['reference.heic', 'reference.avif', 'animated.gif', 'reference.webp', 'transparent.png']) {
    await expect(fileRow(page, name).locator('.file-thumbnail img')).toBeVisible();
  }

  if (isMobile) {
    await page.locator('.preview-stage').evaluate((stage) => {
      stage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', pointerId: 1, clientX: 220, clientY: 80 }));
      stage.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', pointerId: 1, clientX: 110, clientY: 80 }));
    });
  } else {
    await page.getByRole('button', { name: 'Next image' }).click();
  }
  await waitForImage(page, 'reference.heic');
  await expect(page.locator('.preview-dimensions')).toHaveText('96 × 64 px');
  if (!isMobile) await fileRow(page, 'broken.jpg').locator('.file-row').hover();
  await imageFileAction(page, 'broken.jpg', 'Remove');
  await expect(fileRow(page, 'broken.jpg')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export ZIP' })).toBeEnabled();
});

// Each project compares its download to the same byte-level goldens.
const conversionDigests = {
  JPG: '291151fa7d8dbfb9584df2bfeec245314f3cad0540115d4ed9dad6754e49a6d6',
  PNG: 'c8b07d45e692621224271043a30e8928012eada2768eb6f0d6756bc3a1fe03c8',
  WebP: '519d34ae60a935d61367056db1d80fac5fb6e0f3f798d376b3ee0674cffe07b2',
  AVIF: '4a2492158d7b0efb7218bb444caa22f3bf365b8e5857f915e9af440c90f48c21',
};

for (const [label, format, extension] of [
  ['JPG', 'jpeg', 'jpg'], ['PNG', 'png', 'png'], ['WebP', 'webp', 'webp'], ['AVIF', 'heif', 'avif'],
] as const) {
  test(`converts to ${label} with the same dimensions, controls, and quality`, async ({ page, browserName, context }) => {
    const codecAssets = new Set<string>();
    if (label === 'AVIF') context.on('request', request => codecAssets.add(new URL(request.url()).pathname));
    await openImageWorkspace(page);
    await pick(page, 'transparent.png');
    await waitForImage(page, 'transparent.png');
    await expect(toolTab(page, 'Convert')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('region', { name: 'Export', exact: true }).getByRole('checkbox', { name: 'Keep metadata' })).not.toBeChecked();
    await expect(outputFormat(page)).toHaveAttribute('data-select-value', 'original');
    await expect(outputFormat(page)).toHaveText('Keep original format (PNG)');
    await expect(page.getByRole('region', { name: 'Export', exact: true }).getByRole('slider', { name: 'Quality' })).toBeHidden();

    const quality = label === 'PNG' ? undefined : 60;
    await setImageOutput(page, label, quality, label === 'JPG' ? '#000000' : undefined);
    if (quality) await expect(page.getByRole('region', { name: 'Export', exact: true }).getByRole('slider', { name: 'Quality' })).toHaveAttribute('aria-valuenow', String(quality));
    if (label === 'JPG') {
      await expect(page.getByRole('region', { name: 'Export' }).getByLabel('Fill transparent areas with', { exact: true })).toHaveValue('#000000');
    }
    const result = await downloadResult(page, 'Export image');
    expect(result.name).toBe(`transparent.${extension}`);
    const image = sharp(result.bytes);
    const metadata = await image.metadata();
    expect(metadata).toMatchObject({ width: 96, height: 64, format, hasAlpha: format !== 'jpeg' });
    const { data } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (format === 'jpeg') expect([...data.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
    else expect(data[3]).toBe(0);
    if (label === 'AVIF') {
      expect(metadata.compression).toBe('av1');
      const canThread = await page.evaluate(() => crossOriginIsolated && navigator.hardwareConcurrency > 1);
      if (browserName === 'chromium' && canThread) {
        expect([...codecAssets]).toEqual(expect.arrayContaining([
          expect.stringMatching(/^\/_filekit\/[a-f0-9]{20}\/workers\/avif_enc_mt\.worker-.*\.mjs$/),
          expect.stringMatching(/^\/_filekit\/[a-f0-9]{20}\/workers\/avif_enc_mt\.js$/),
        ]));
      }
    }
    expect(sha256(result.bytes)).toBe(conversionDigests[label]);
  });
}

test('undo and redo are per file and ZIP uses each active edit history', async ({ page, isMobile }) => {
  await openImageWorkspace(page);
  await pick(page, 'oriented.jpg', 'transparent.png', 'unsupported.txt');
  await waitForImage(page, 'oriented.jpg');
  await toolTab(page, 'Resize').click();
  await setImageOutput(page, 'WebP', 92);
  await chooseOption(page.getByRole('combobox', { name: 'Preset', exact: true }), 'half');
  await page.getByRole('button', { name: 'Apply resize' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('32 × 48 px');

  if (isMobile) await page.getByRole('button', { name: 'Undo' }).click();
  else await page.keyboard.press('Control+z');
  await expect(page.locator('.preview-dimensions')).toHaveText('64 × 96 px');
  await expect(outputFormat(page)).toHaveAttribute('data-select-value', 'webp');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('32 × 48 px');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeEnabled();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('64 × 96 px');

  await expect(page.getByRole('button', { name: 'Redo' })).toBeEnabled();
  await fileRow(page, 'transparent.png').locator('.select-file').click();
  await waitForImage(page, 'transparent.png');
  await expect(outputFormat(page)).toHaveAttribute('data-select-value', 'original');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

  const result = await downloadResult(page, 'Export ZIP');
  expect(result.name).toBe('filekit-images.zip');
  await expect(page.getByText('Downloaded filekit-images.zip', { exact: true }).or(
    page.getByRole('link', { name: 'Save to device', exact: true }))).toBeVisible();
  const entries = unzipSync(result.bytes);
  expect(Object.keys(entries)).toEqual(['oriented.webp', 'transparent.png']);
  const oriented = await sharp(entries['oriented.webp']).metadata();
  expect(oriented).toMatchObject({ format: 'webp', width: 64, height: 96 });
  expect(oriented.exif).toBeUndefined();
  expect(oriented.orientation).toBeUndefined();
  expect(await sharp(entries['transparent.png']).metadata()).toMatchObject({ format: 'png', width: 96, height: 64, hasAlpha: true });
});

test('reports progress and cancels a worker export before a successful retry', async ({ page }) => {
  await openImageWorkspace(page);
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  await setImageOutput(page, 'JPG', 60, '#000000');

  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const encoder = /mozjpeg_enc.*\.wasm/;
  await page.context().route(encoder, async (route) => {
    await gate;
    await route.continue().catch(() => {}); // Canceling terminates the worker holding this request.
  });
  await page.getByRole('button', { name: 'Export image' }).click();
  try {
    await expect(status(page)).toHaveText('Step 3 of 3: Encoding image');
    await expect(page.getByRole('progressbar', { name: 'Export progress' })).toHaveAttribute('aria-valuenow', '66');
    await expect(page.getByRole('region', { name: 'Export', exact: true }).getByText(/\ds elapsed/)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel export' }).click();
    await expect(status(page)).toHaveText('Export canceled.');
    await expect(page.getByRole('link', { name: 'Save to device' })).toHaveCount(0);
  } finally {
    release();
    await page.context().unroute(encoder);
  }
  expect((await downloadResult(page, 'Export image')).name).toBe('transparent.jpg');
});

test('cancels preview intake and retries the same file', async ({ page, context }) => {
  await openImageWorkspace(page);
  const workerUrl = '**/workers/image.worker.js';
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await context.route(workerUrl, async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });

  await pick(page, 'transparent.png');
  try {
    await expect(status(page)).toHaveText('Step 1 of 2: Preparing image');
    await page.getByRole('button', { name: 'Cancel preview' }).click();
    await expect(page.getByText('Preview canceled.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export image' })).toBeDisabled();
  } finally {
    release();
    await context.unroute(workerUrl);
  }
  await page.getByRole('button', { name: 'Retry preview' }).click();
  await waitForImage(page, 'transparent.png');
});
