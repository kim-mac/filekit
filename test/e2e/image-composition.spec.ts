import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import sharp from 'sharp';
import { downloadResult, imageFileAction, setImageOutput, toolTab } from './helpers';

async function file(background: string) {
  const buffer = await sharp({ create: { width: 80, height: 40, channels: 3, background } }).png().toBuffer();
  return { name: background + '.png', mimeType: 'image/png', buffer };
}

test('combines in Files order in all layouts', async ({ page }) => {
  await page.goto('/images/?tool=combine');
  await expect(toolTab(page, 'Combine')).toHaveAttribute('aria-selected', 'true');
  const input = page.getByLabel('Image files');
  await input.setInputFiles(await file('red'));
  await expect(page.getByText('Add at least 2 images to combine')).toBeVisible();
  await input.setInputFiles(await Promise.all(['blue', 'green'].map(file)));
  for (const [label, width, height] of [['Side by side', 256, 40], ['Stacked', 80, 136], ['Grid', 168, 88]] as const) {
    await page.getByRole('radio', { name: label }).check();
    await expect(page.locator('.preview-dimensions')).toHaveText(width + ' × ' + height + ' px');
    await expect(page.getByRole('img', { name: 'Preview of combined images' })).toBeVisible();
    const image = sharp((await downloadResult(page, 'Export image')).bytes);
    expect(await image.metadata()).toMatchObject({ width, height, format: 'png' });
    expect([...(await image.raw().toBuffer()).subarray(0, 3)]).toEqual([255, 0, 0]);
  }
  await imageFileAction(page, 'red.png', 'Move right');
  const reordered = sharp((await downloadResult(page, 'Export image')).bytes);
  expect([...(await reordered.raw().toBuffer()).subarray(0, 3)]).toEqual([0, 0, 255]);
  await page.getByRole('radio', { name: 'Color', exact: true }).check();
  await setImageOutput(page, 'JPG');
  expect(await sharp((await downloadResult(page, 'Export image')).bytes).metadata()).toMatchObject({ format: 'jpeg' });
});

test('circle deep link and default rectangle export', async ({ page }) => {
  for (const circle of [true, false]) {
    await page.goto('/images/?tool=crop' + (circle ? '&shape=circle' : ''));
    await expect(toolTab(page, 'Crop')).toHaveAttribute('aria-selected', 'true');
    await page.getByLabel('Image files').setInputFiles(await file('red'));
    await expect(page.getByRole('group', { name: 'Crop box' })).toBeVisible();
    await expect(page.getByRole('radio', { name: circle ? 'Circle' : 'Rectangle' })).toBeChecked();
    if (circle) await setImageOutput(page, 'JPG');
    if (!circle) await page.getByRole('radio', { name: '1:1', exact: true }).check();
    await page.getByRole('button', { name: 'Apply crop' }).click();
    await expect(page.locator('.preview-dimensions')).toHaveText('40 × 40 px');
    const image = sharp((await downloadResult(page, 'Export image')).bytes);
    expect(await image.metadata()).toMatchObject({ width: 40, height: 40, format: 'png' });
    expect((await image.ensureAlpha().raw().toBuffer())[3]).toBe(circle ? 0 : 255);
  }
});

test('favicon deep link previews and packages all files', async ({ page }) => {
  await page.goto('/images/?tool=favicon');
  await expect(toolTab(page, 'Favicon')).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Image files').setInputFiles(await file('red'));
  await expect(page.getByRole('img', { name: /px icon/ })).toHaveCount(3);
  const zip = unzipSync((await downloadResult(page, 'Export ZIP')).bytes);
  expect(Object.keys(zip).sort()).toEqual(['README.txt', 'android-chrome-192x192.png', 'android-chrome-512x512.png',
    'apple-touch-icon.png', 'favicon-16x16.png', 'favicon-32x32.png', 'favicon.ico', 'site.webmanifest']);
});

test('launch pages open the matching Images settings', async ({ page }) => {
  for (const [slug, name] of [['combine-images', 'Combine'], ['favicon-generator', 'Favicon'], ['circle-crop', 'Crop']]) {
    await page.goto('/tools/' + slug + '/');
    await expect(toolTab(page, name)).toHaveAttribute('aria-selected', 'true');
    if (name === 'Crop') await expect(page.getByRole('radio', { name: 'Circle' })).toBeChecked();
  }
});
