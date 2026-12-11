import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { downloadAfter, fileRow, toolTab, waitForImage } from './helpers';

const path = '/images/?tool=watermark';
const panel = (page: Page) => page.getByRole('tabpanel', { name: 'Watermark' });
const slider = (page: Page, name: string) => panel(page).getByRole('slider', { name, exact: true });
const apply = (page: Page) => panel(page).getByRole('button', { name: 'Apply watermark' });
const preview = (page: Page) => page.locator('.watermark-preview');

test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Watermark coverage uses desktop Chromium');
});

async function photo(name: string, width: number, height: number) {
  const buffer = await sharp({ create: { width, height, channels: 3, background: '#183957' } }).png().toBuffer();
  return { name, mimeType: 'image/png', buffer, width, height };
}

async function downloadFile(page: Page, name: string) {
  await fileRow(page, name).getByRole('button', { name: `Actions for ${name}`, exact: true }).click();
  const download = await downloadAfter(page, () => page.getByRole('menuitem', { name: 'Download', exact: true }).click());
  return readFile((await download.path())!);
}

for (const theme of ['light', 'dark'] as const) {
  test(`shows a full-width Watermark text field in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto(path);
    await page.getByLabel('Image files').setInputFiles(await photo('source.png', 320, 210));
    await waitForImage(page, 'source.png');

    const input = panel(page).getByRole('textbox', { name: 'Watermark text', exact: true });
    const tip = panel(page).getByRole('button', { name: 'About Watermark text', exact: true });
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    await expect(input).toBeVisible();
    await expect(input).toHaveAttribute('placeholder', '© 2026 Your name');
    const box = await input.boundingBox();
    const row = await tip.boundingBox();
    const field = await input.locator('..').boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(row!.y + row!.height);
    expect(box!.width).toBeCloseTo(field!.width);
    await expect(input).toHaveCSS('border-top-style', 'solid');
    await expect(input).toHaveCSS('border-top-width', '1px');
    await expect(input).toHaveCSS('border-top-color', theme === 'light' ? 'rgb(133, 133, 133)' : 'rgb(124, 124, 124)');
    await expect(input).toHaveCSS('padding-left', '8px');
    await expect(input).toHaveCSS('background-color', theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(28, 28, 28)');

    await tip.focus();
    await page.keyboard.press('Tab');
    await expect(input).toBeFocused();
    await expect(input).toHaveCSS('outline-style', 'solid');
    await expect(input).toHaveCSS('outline-width', '2px');
    await expect(input).toHaveCSS('outline-color', theme === 'light' ? 'rgb(18, 108, 60)' : 'rgb(64, 218, 131)');
    await input.clear();
    expect(await input.evaluate(node => node.matches(':placeholder-shown'))).toBe(true);
    await input.fill('FileKit');
    await expect(input).toHaveValue('FileKit');
  });
}

test('opens Watermark from its deep link and tiles text over both originals at full size', async ({ page }) => {
  await page.goto(path);
  await expect(toolTab(page, 'Watermark')).toHaveAttribute('aria-selected', 'true');
  await expect(panel(page).getByRole('textbox', { name: 'Watermark text' })).toHaveValue(`© ${new Date().getFullYear()}`);
  const images = [await photo('portrait.png', 550, 1200), await photo('landscape.png', 1700, 650)];
  await page.getByLabel('Image files').setInputFiles(images);
  await waitForImage(page, images[0].name);
  const batch = panel(page).getByRole('checkbox', { name: 'Apply to all 2 images' });
  await expect(batch).toBeChecked();
  await panel(page).getByRole('textbox', { name: 'Watermark text' }).fill('FileKit');
  await panel(page).getByRole('radio', { name: 'Tiled' }).check();
  await expect(slider(page, 'Rotation')).toHaveAttribute('aria-valuenow', '-30');
  await expect(panel(page).getByRole('button', { name: 'Bottom right' })).toBeDisabled();
  await expect(preview(page)).toBeVisible();
  await apply(page).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(fileRow(page, images[0].name).getByText('Edited', { exact: true })).toHaveCount(0);
  await expect(preview(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();

  for (const image of images) {
    await expect(fileRow(page, image.name)).toContainText('Edited');
    const bytes = await downloadFile(page, image.name);
    const output = sharp(bytes);
    expect(await output.metadata()).toMatchObject({ format: 'png', width: image.width, height: image.height });
    const actual = await output.removeAlpha().raw().toBuffer();
    const original = await sharp(image.buffer).removeAlpha().raw().toBuffer();
    expect(actual.equals(original)).toBe(false);
  }
});

test('moves and exports a transparent PNG logo for the selected file, then restores and resets its settings', async ({ page }) => {
  const first = await photo('source.png', 320, 210);
  const second = await photo('other.png', 210, 320);
  await page.goto(path);
  await page.getByLabel('Image files').setInputFiles([first, second]);
  await waitForImage(page, first.name);
  await panel(page).getByRole('textbox', { name: 'Watermark text' }).fill('Keep locally');
  await panel(page).getByRole('radio', { name: 'Logo', exact: true }).check();
  const logo = await sharp({ create: { width: 100, height: 60, channels: 4, background: '#00000000' } })
    .composite([{ input: { create: { width: 50, height: 60, channels: 4, background: '#ff0000' } }, left: 50, top: 0 }])
    .png().toBuffer();
  await panel(page).getByLabel('Logo file', { exact: true }).setInputFiles({ name: 'transparent-logo.png', mimeType: 'image/png', buffer: logo });
  await expect(panel(page).getByRole('img', { name: 'Watermark logo preview' })).toBeVisible();
  const handle = page.getByRole('button', { name: 'Move watermark' });
  await expect(handle).toBeVisible();
  await handle.scrollIntoViewIfNeeded();
  const initial = (await handle.boundingBox())!;
  await page.mouse.move(initial.x + initial.width / 2, initial.y + initial.height / 2);
  await page.mouse.down();
  await page.mouse.move(initial.x + initial.width / 2 - 50, initial.y + initial.height / 2 - 35, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await handle.boundingBox())!.x).toBeLessThan(initial.x - 20);
  await expect(panel(page).getByRole('button', { name: 'Bottom right' })).toHaveAttribute('aria-pressed', 'false');
  await slider(page, 'Opacity').press('End');
  await panel(page).getByRole('checkbox', { name: 'Apply to all 2 images' }).uncheck();
  await apply(page).click();
  await expect(fileRow(page, first.name)).toContainText('Edited');
  await expect(fileRow(page, second.name).getByText('Edited', { exact: true })).toHaveCount(0);
  const output = sharp(await downloadFile(page, first.name));
  expect(await output.metadata()).toMatchObject({ format: 'png', width: first.width, height: first.height });
  const pixels = await output.removeAlpha().raw().toBuffer();
  const original = await sharp(first.buffer).raw().toBuffer();
  let opaqueLogoPixels = 0;
  for (let index = 0; index < pixels.length; index += 3) {
    if (pixels[index] === 255 && pixels[index + 1] === 0 && pixels[index + 2] === 0) opaqueLogoPixels++;
  }
  expect(opaqueLogoPixels).toBeGreaterThan(300);
  expect(pixels.subarray(0, 3)).toEqual(original.subarray(0, 3));

  await page.reload();
  await expect(panel(page).getByRole('radio', { name: 'Logo', exact: true })).toBeChecked();
  await expect(panel(page).getByRole('img', { name: 'Watermark logo preview' })).toBeVisible();
  await expect(slider(page, 'Opacity')).toHaveAttribute('aria-valuenow', '100');
  await expect(panel(page).getByRole('button', { name: 'Bottom right' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByLabel('Image files').setInputFiles(first);
  await waitForImage(page, first.name);
  await panel(page).getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(panel(page).getByRole('textbox', { name: 'Watermark text' })).toHaveValue(`© ${new Date().getFullYear()}`);
  await expect(slider(page, 'Opacity')).toHaveAttribute('aria-valuenow', '45');
  await page.reload();
  await expect(panel(page).getByRole('radio', { name: 'Text', exact: true })).toBeChecked();
  await page.getByLabel('Image files').setInputFiles(first);
  await waitForImage(page, first.name);
  await panel(page).getByRole('radio', { name: 'Logo', exact: true }).check();
  await expect(panel(page).getByRole('img', { name: 'Watermark logo preview' })).toHaveCount(0);
  await expect(apply(page)).toBeDisabled();
});

test('the watermark guide opens the Images tool', async ({ page }) => {
  await page.goto('/tools/watermark-image/');
  await expect(page).toHaveTitle('Add Watermark to Photos – Free, No Signup | FileKit');
  await expect(toolTab(page, 'Watermark')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('link', { name: 'Open Watermark in Images' }).click();
  await expect(page).toHaveURL(path);
  await expect(toolTab(page, 'Watermark')).toHaveAttribute('aria-selected', 'true');
});
