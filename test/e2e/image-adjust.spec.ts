import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { chooseOption, downloadResult, setImageOutput, toolTab, waitForImage } from './helpers';

test('opens Adjust after Crop and finds its catalog pages and search entry', async ({ page, isMobile }) => {
  for (const slug of ['adjust-image', 'photo-filters', 'black-and-white-photo']) {
    await page.goto('/tools/' + slug + '/');
    await expect(toolTab(page, 'Adjust')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: 'About Filters' })).toBeEnabled();
  }
  await page.goto('/images/');
  const names = await page.getByRole('tablist', { name: 'Available tools' }).getByRole('tab')
    .evaluateAll(tabs => tabs.map(tab => tab.getAttribute('aria-label') || tab.textContent?.trim()));
  expect(names[names.indexOf('Crop') + 1]).toBe('Adjust');
  const search = page.getByRole('button', { name: 'Search FileKit' });
  if (isMobile) await search.click();
  else await search.press('Control+k');
  await page.getByRole('combobox', { name: 'Search categories, tools, and actions' }).fill('adjust');
  await page.getByRole('option', { name: 'Adjust', exact: true }).click();
  await expect(page).toHaveURL('/tools/adjust-image/');
});

test('previews, resets, compares, and replays Adjust between Crop and Beautify', async ({ page, isMobile }) => {
  test.setTimeout(120_000);
  await page.goto('/images/');
  const input = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#5078a0' } }).png().toBuffer();
  await page.getByLabel('Image files').setInputFiles({ name: 'adjust.png', mimeType: 'image/png', buffer: input });
  await waitForImage(page, 'adjust.png');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const slider = (name: string) => page.getByRole('slider', { name, exact: true });
  const dimensions = page.locator('.preview-dimensions');
  await toolTab(page, 'Crop').click();
  await page.getByRole('radio', { name: '1:1', exact: true }).check();
  await button('Apply crop').click();
  await expect(dimensions).toHaveText('600 × 600 px');
  await toolTab(page, 'Adjust').click();
  const vividThumbnail = button('Vivid').locator('canvas');
  await expect(vividThumbnail).toBeVisible();
  await button('Vivid').click();
  await expect(button('Vivid')).toHaveAttribute('aria-pressed', 'true');
  const live = page.locator('canvas.adjust-live-preview[data-rendered]');
  await expect(live).toBeVisible();
  const readPixel = () => live.evaluate(canvas =>
    [...(canvas as HTMLCanvasElement).getContext('2d')!.getImageData(20, 20, 1, 1).data]);
  const vividPixel = await readPixel();
  await slider('Brightness').press('ArrowRight');
  await expect.poll(readPixel).not.toEqual(vividPixel);
  if (isMobile) await slider('Brightness').press('0');
  else await slider('Brightness').dblclick();
  await expect(slider('Brightness')).toHaveAttribute('aria-valuenow', '0');
  await slider('Strength').press('Home');
  await expect(live).toHaveCount(0);
  await button('Reset').click();
  await expect(button('Original')).toHaveAttribute('aria-pressed', 'true');
  await expect(slider('Saturation')).toHaveAttribute('aria-valuenow', '0');
  await expect(slider('Strength')).toHaveAttribute('aria-valuenow', '100');

  await button('B&W').click();
  await button('Compare').click();
  await expect(page.getByRole('slider', { name: 'Before and after split' })).toBeVisible();
  await expect(live).toBeVisible();
  await button('Compare').click();
  await button('Apply adjust').click();
  await expect(live).toHaveCount(0);
  await expect(button('Compare')).toBeEnabled();
  await setImageOutput(page, 'PNG');
  const applied = await downloadResult(page, 'Export image');
  const pixels = (bytes: Buffer) => sharp(bytes).removeAlpha().raw().toBuffer();
  expect(await sharp(applied.bytes).metadata()).toMatchObject({ width: 600, height: 600, format: 'png' });
  expect([...(await pixels(applied.bytes)).subarray(0, 3)]).toEqual([114, 114, 114]);

  await button('Undo').click();
  await expect(button('Redo')).toBeEnabled();
  const undone = await downloadResult(page, 'Export image');
  expect([...(await pixels(undone.bytes)).subarray(0, 3)]).toEqual([80, 120, 160]);
  await button('Redo').click();
  await expect(button('Redo')).toBeDisabled();
  await toolTab(page, 'Beautify').click();
  await chooseOption(page.getByRole('combobox', { name: 'Export scale' }), '1');
  await button('Apply beautify').click();
  await expect(dimensions).toHaveText('696 × 696 px');
  const chained = await downloadResult(page, 'Export image');
  expect(await sharp(chained.bytes).metadata()).toMatchObject({ width: 696, height: 696, format: 'png' });
  const center = (348 * 696 + 348) * 3;
  expect([...(await pixels(chained.bytes)).subarray(center, center + 3)]).toEqual([114, 114, 114]);
});

test('Invert thumbnail, live preview and applied export agree', async ({ page }) => {
  await page.goto('/tools/adjust-image/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(button('Original')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/tools/invert-image/');
  await expect(toolTab(page, 'Adjust')).toHaveAttribute('aria-selected', 'true');
  const buffer = await sharp({ create: { width: 96, height: 64, channels: 3, background: '#1450aa' } }).png().toBuffer();
  await page.getByLabel('Image files').setInputFiles({ name: 'color.png', mimeType: 'image/png', buffer });
  await waitForImage(page, 'color.png');
  await expect(button('Invert')).toHaveAttribute('aria-pressed', 'true');
  const pixel = (canvas: HTMLCanvasElement) => [...canvas.getContext('2d')!.getImageData(1, 1, 1, 1).data];
  const live = page.locator('.adjust-live-preview[data-rendered]');
  const inverted = await live.evaluate(pixel);
  expect(inverted).toEqual([235, 175, 85, 255]);
  expect(await button('Invert').locator('canvas').evaluate(pixel)).toEqual(inverted);
  await button('Apply adjust').click();
  await expect(button('Undo')).toBeEnabled();
  await expect(button('Original')).toHaveAttribute('aria-pressed', 'true');
  await expect(live).toHaveCount(0);
  const { bytes } = await downloadResult(page, 'Export image');
  expect([...(await sharp(bytes).ensureAlpha().raw().toBuffer()).subarray(0, 4)]).toEqual(inverted);
});
