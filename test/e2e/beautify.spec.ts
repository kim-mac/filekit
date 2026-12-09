import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { chooseOption, downloadResult, openImageWorkspace, pick, sendFiles, setImageOutput, toolTab, waitForImage } from './helpers';

const launch = '/tools/beautify-screenshot/';

async function openBeautify(page: Page) {
  await page.goto(launch);
  await expect(toolTab(page, 'Beautify')).toHaveAttribute('aria-selected', 'true');
  const tip = page.getByRole('button', { name: 'About Canvas size' });
  await expect(async () => {
    await tip.click();
    await expect(page.getByRole('tooltip')).toContainText('Changes the shape', { timeout: 600 });
  }).toPass();
  await page.keyboard.press('Escape');
}

test('opens Beautify for a pasted screenshot and exports the live draft at 2×', async ({ page }) => {
  await openBeautify(page);
  await expect(page.getByText('Add an image to use Beautify.', { exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Canvas size' })).toBeDisabled();
  await sendFiles(page, 'paste', ['oriented.png']);
  await waitForImage(page, 'oriented.png');
  const canvas = page.locator('.preview-stage');
  const preview = page.getByRole('img', { name: 'Preview of oriented.png' });
  await chooseOption(page.getByRole('combobox', { name: 'Canvas size' }), 'square');
  const gradient = page.getByRole('button', { name: 'Blue Hour', exact: true });
  await expect(gradient).toHaveAttribute('aria-pressed', 'true');
  const digest = async () => {
    await expect(canvas).toHaveAttribute('aria-busy', 'false');
    await expect(preview).toHaveAttribute('data-live-preview', 'true');
    return preview.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const sample = document.createElement('canvas');
      sample.width = sample.height = 32;
      const context = sample.getContext('2d')!;
      context.drawImage(image, 0, 0, 32, 32);
      return [...context.getImageData(0, 0, 32, 32).data];
    });
  };
  const gradientPixels = await digest();
  await gradient.focus();
  await page.keyboard.press('ArrowRight');
  const peach = page.getByRole('button', { name: 'Peach Sky', exact: true });
  await expect(peach).toBeFocused();
  await expect(peach).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Enter');
  await expect(peach).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(digest).not.toEqual(gradientPixels);
  const peachPixels = await digest();
  const waves = page.getByRole('button', { name: 'Waves', exact: true });
  await waves.click();
  await expect(waves).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(digest).not.toEqual(peachPixels);
  const swatch = () => waves.locator('canvas').evaluate((element: HTMLCanvasElement) => element.toDataURL());
  const blobs = () => page.getByRole('button', { name: 'Soft blobs', exact: true }).locator('canvas')
    .evaluate((element: HTMLCanvasElement) => element.toDataURL());
  const beforeSwatch = await swatch();
  const beforeBlobs = await blobs();
  const before = await digest();
  await page.getByRole('button', { name: 'Shuffle', exact: true }).click();
  await expect.poll(swatch).not.toEqual(beforeSwatch);
  expect(await blobs()).toEqual(beforeBlobs);
  await expect.poll(digest).not.toEqual(before);
  await expect(page.getByLabel('Beautify output dimensions')).toHaveText('2160 × 2160 px');
  const { name, bytes } = await downloadResult(page, 'Export image');
  expect(name).toBe('oriented.png');
  expect(await sharp(bytes).metadata()).toMatchObject({ width: 2160, height: 2160, format: 'png' });

  await page.getByRole('button', { name: 'Apply beautify' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('2160 × 2160 px');
  await expect(preview).not.toHaveAttribute('data-live-preview', 'true');
  const committed = await downloadResult(page, 'Export image');
  expect(committed.bytes.equals(bytes)).toBe(true);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByLabel('Beautify output dimensions')).toHaveText('64 × 96 px');
  await expect(preview).not.toHaveAttribute('data-live-preview', 'true');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.getByLabel('Beautify output dimensions')).toHaveText('2160 × 2160 px');
});

test('copies a beautified screenshot as PNG after cropping', async ({ context, page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Real clipboard permission is exercised in Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openBeautify(page);
  await sendFiles(page, 'paste', ['oriented.png']);
  await waitForImage(page, 'oriented.png');
  await toolTab(page, 'Crop').click();
  await page.getByRole('radio', { name: '1:1', exact: true }).check();
  await page.getByRole('button', { name: 'Apply crop' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('64 × 64 px');
  await toolTab(page, 'Beautify').click();
  await page.getByRole('button', { name: 'Transparent', exact: true }).click();
  await page.getByRole('button', { name: 'Copy image', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Export' }).getByRole('status').filter({ hasText: /^Copied$/ }))
    .toBeVisible({ timeout: 25_000 });
  const bytes = await page.evaluate(async () => {
    const item = (await navigator.clipboard.read()).find(item => item.types.includes('image/png'))!;
    return [...new Uint8Array(await (await item.getType('image/png')).arrayBuffer())];
  });
  expect(await sharp(Buffer.from(bytes)).metadata()).toMatchObject({ width: 320, height: 320, format: 'png', hasAlpha: true });
});

test('adds and replaces a custom background with the picker, drop, and paste', async ({ page }) => {
  await openBeautify(page);
  await sendFiles(page, 'paste', ['oriented.png']);
  await waitForImage(page, 'oriented.png');
  const backdrop = async (color: string) => sharp({ create: { width: 80, height: 40, channels: 3, background: color } }).png().toBuffer();
  const upload = page.getByRole('button', { name: 'Upload image', exact: true });
  const chooser = page.waitForEvent('filechooser');
  await upload.click();
  await (await chooser).setFiles({ name: 'background.png', mimeType: 'image/png', buffer: await backdrop('#d43362') });
  const custom = page.getByRole('button', { name: 'Custom background image', exact: true });
  await expect(custom).toHaveAttribute('aria-pressed', 'true');
  await chooseOption(page.getByRole('combobox', { name: 'Background sizing' }), 'tile');
  await chooseOption(page.getByRole('combobox', { name: 'Background position' }), 'top-left');

  const corner = async () => {
    const { bytes } = await downloadResult(page, 'Export image');
    const output = sharp(bytes);
    expect(await output.metadata()).toMatchObject({ width: 320, height: 384 });
    return [...await output.ensureAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer()];
  };
  expect(await corner()).toEqual([212, 51, 98, 255]);

  for (const [type, color, pixel] of [
    ['drop', '#468c27', [70, 140, 39, 255]], ['paste', '#264be0', [38, 75, 224, 255]],
  ] as const) {
    const swatch = () => custom.locator('canvas').evaluate((element: HTMLCanvasElement) => element.toDataURL());
    const previous = await swatch();
    await custom.focus();
    await custom.evaluate((element, { type, bytes }) => {
      const data = new DataTransfer();
      data.items.add(new File([new Uint8Array(bytes)], 'replacement.png', { type: 'image/png' }));
      const event = type === 'drop'
        ? new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
        : new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      if (type === 'paste') Object.defineProperty(event, 'clipboardData', { value: data });
      element.dispatchEvent(event);
    }, { type, bytes: [...await backdrop(color)] });
    await expect.poll(swatch).not.toEqual(previous);
    await expect(page.getByRole('img', { name: 'Preview of oriented.png' })).toBeVisible();
    await expect(page.getByText('replacement.png', { exact: true })).toHaveCount(0);
    expect(await corner()).toEqual(pixel);
  }
  await page.reload();
  await expect(upload).toHaveAttribute('aria-disabled', 'true');
  await expect(custom).toHaveCount(0);
});

test('saves a beautified PNG when clipboard writing is unavailable', async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await openImageWorkspace(page);
  await pick(page, 'oriented.png');
  await waitForImage(page, 'oriented.png');
  await toolTab(page, 'Beautify').click();
  await expect(page.getByLabel('Beautify output dimensions')).toHaveText('320 × 384 px');
  if (!isMobile) await setImageOutput(page, 'JPG');
  await page.getByRole('button', { name: 'Copy image', exact: true }).click();
  const save = page.getByRole('link', { name: /Save (again|to device)/ });
  await expect(save).toHaveAttribute('download', 'oriented.png', { timeout: 25_000 });
  await expect(page.getByText('Clipboard unavailable. PNG ready to save.')).toBeVisible();
});

test('downloads the encoded PNG if clipboard writing is denied', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Exercise asynchronous clipboard denial in Chromium');
  await page.addInitScript(() => {
    navigator.clipboard.write = async () => { throw new DOMException('Clipboard denied', 'NotAllowedError'); };
  });
  await openImageWorkspace(page);
  await pick(page, 'oriented.png');
  await waitForImage(page, 'oriented.png');
  await toolTab(page, 'Beautify').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Copy image', exact: true }).click();
  expect((await download).suggestedFilename()).toBe('oriented.png');
});
