import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { chooseOption, downloadResult, expectContrast, expectZipEstimate, fileRow, fixtureBytes, imageFileAction, openImageWorkspace, pick, selectFormat, sha256, toolTab, waitForEstimates, waitForFonts, waitForImage } from './helpers';

test('hides icon sizes and aligns empty Resize settings before intake', async ({ page }) => {
  await openImageWorkspace(page);
  for (const dimension of ['Width', 'Height']) {
    const field = page.getByRole('spinbutton', { name: dimension, exact: true });
    await expect(field).toHaveValue('');
    await expect(field).toHaveAttribute('placeholder', '—');
  }
  await waitForFonts(page);
  const tips = await Promise.all(['Preset', 'Units'].map(async name => {
    const tip = page.getByRole('button', { name: `About ${name}` });
    await expect(tip).toBeVisible();
    return tip.boundingBox();
  }));
  expect(tips[0]!.y).toBeCloseTo(tips[1]!.y, 0);
  const iconSizes = page.getByRole('group', { name: 'Icon sizes' }).getByRole('button');
  await expect(iconSizes).toHaveCount(0);
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  await selectFormat(page, 'ICO');
  await expect(iconSizes).toHaveCount(6);
  await expect(iconSizes.first()).toBeEnabled();
  await expect(iconSizes.first()).toHaveAttribute('aria-pressed', 'true');
});

test('keeps unchanged PNG bytes and measures the optimized edited output', async ({ page }) => {
  const original = await fixtureBytes('transparent.png');
  await openImageWorkspace(page);
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  const estimate = page.locator('.export-summary .output-estimate strong');
  const card = fileRow(page, 'transparent.png');
  const size = card.locator('.file-size');
  await expect(estimate).toHaveText(`${original.length} B`);
  await expect(size).toHaveAttribute('title', `≈ ${original.length} B (Original: ${original.length} B)`);
  await expect(page.getByText(/^ZIP:/)).toHaveCount(0);
  const untouched = await downloadResult(page, 'Export image');
  expect(sha256(untouched.bytes)).toBe(sha256(original));

  await toolTab(page, 'Crop').click();
  await page.getByRole('button', { name: 'Rotate right', exact: true }).click();
  await page.getByRole('button', { name: 'Apply crop' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('64 × 96 px');
  await expect(card).toContainText('64 × 96 px');
  await expect(card).toContainText('Edited');
  await expect(estimate).toHaveText(/^\d+ B$/);
  const measured = await estimate.textContent();
  const edited = await downloadResult(page, 'Export image');
  expect(sha256(edited.bytes)).not.toBe(sha256(original));
  expect(edited.bytes.length).toBeLessThan(original.length * 1.5);
  expect(measured).toBe(`${edited.bytes.length} B`);
  await expect(size).toHaveAttribute('data-estimated-bytes', String(edited.bytes.length));
  await expect(card.getByText('Edited', { exact: true })).toHaveCount(0);
  expect(await sharp(edited.bytes).metadata()).toMatchObject({ width: 64, height: 96, hasAlpha: true });
  await pick(page, 'reference.webp');
  await expectZipEstimate(page, 2);
});

test('resizes with locked and independent dimensions, presets, and history', async ({ page }, info) => {
  test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Desktop and touch resize controls');
  await openImageWorkspace(page);
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  const width = page.getByRole('spinbutton', { name: 'Width', exact: true });
  const height = page.getByRole('spinbutton', { name: 'Height', exact: true });
  const lock = page.getByRole('checkbox', { name: 'Lock aspect ratio' });
  const preset = page.getByRole('combobox', { name: 'Preset', exact: true });
  const result = page.getByLabel('Resulting dimensions');
  await expect(lock).toBeChecked();
  await width.fill('72');
  await expect(height).toHaveValue('48');
  await chooseOption(page.getByRole('combobox', { name: 'Units', exact: true }), '%');
  await expect(width).toHaveValue('75');
  await height.fill('25');
  await expect(result).toHaveText('24 × 16 px');
  await lock.uncheck();
  await width.fill('50');
  await expect(result).toHaveText('48 × 16 px');
  await chooseOption(preset, 'square');
  await expect(result).toHaveText('1,080 × 1,080 px');
  await chooseOption(preset, 'half');
  await expect(lock).toBeChecked();
  await expect(result).toHaveText('48 × 32 px');
  await page.getByRole('button', { name: 'Apply resize' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('48 × 32 px');
  await expect(preset).toHaveAttribute('data-select-value', 'custom');
  await chooseOption(preset, 'half');
  await expect(result).toHaveText('24 × 16 px');
  await toolTab(page, 'Crop').click();
  await page.getByRole('radio', { name: '1:1', exact: true }).check();
  await page.getByRole('button', { name: 'Apply crop' }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('32 × 32 px');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('48 × 32 px');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(page.locator('.preview-dimensions')).toHaveText('32 × 32 px');
  const resultFile = await downloadResult(page, 'Export image');
  expect(await sharp(resultFile.bytes).metadata()).toMatchObject({ width: 32, height: 32, format: 'png', hasAlpha: true });
});

test('switches file views and preserves thumbnails, selection, order, and full names', async ({ page }) => {
  const name = 'transparent.png';
  await openImageWorkspace(page);
  await pick(page, name, 'oriented.png', 'reference.webp');
  await waitForImage(page, name);
  const list = page.getByRole('list', { name: 'Added files' });
  await expect(list).toHaveAttribute('data-view', 'grid');
  await expect(list.locator('img')).toHaveCount(3);
  const row = fileRow(page, name);
  await expect(row.locator('.select-file')).toHaveAttribute('title', name);
  await expect(row).toContainText('PNG · 96 × 64 px');
  await page.getByRole('button', { name: 'Show list view' }).click();
  await expect(list).toHaveAttribute('data-view', 'list');
  await imageFileAction(page, name, 'Move right');
  await expect(list.locator('.file-name')).toHaveText(['oriented.png', name, 'reference.webp']);
  await page.getByRole('button', { name: 'Show grid view' }).click();
  await expect(list).toHaveAttribute('data-view', 'grid');
  await expect(row.locator('.select-file')).toHaveAttribute('aria-current', 'true');
  await expect(list.locator('img')).toHaveCount(3);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`captures the Images crop workspace in ${colorScheme}`, async ({ page, isMobile }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Chromium screenshots');
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await openImageWorkspace(page);
    const fixture = await sharp('docs/design/images-workspace-reference.webp')
      .extract({ left: 115, top: 293, width: 681, height: 347 }).resize(761, 418, { fit: 'fill' }).png().toBuffer();
    await page.getByLabel('Image files').setInputFiles({ name: 'Benchmark comparison.png', mimeType: 'image/png', buffer: fixture });
    await waitForImage(page, 'Benchmark comparison.png');
    await expect(page.getByRole('checkbox', { name: 'Lock aspect ratio' })).toBeChecked();
    expectContrast(await page.locator('.resize-lock input').evaluate(input => {
      const check = getComputedStyle(input);
      return {
        'Checkbox checkmark': [getComputedStyle(input, '::after').borderBottomColor, check.backgroundColor, 3],
        'Checkbox boundary': [check.backgroundColor, check.getPropertyValue('--surface'), 3],
      };
    }));
    await toolTab(page, 'Crop').click();
    await expect(page.getByRole('group', { name: 'Crop box' })).toBeVisible();
    await waitForFonts(page);
    await waitForEstimates(page);
    await page.locator('h1').click();
    const zip = page.getByRole('button', { name: 'Export ZIP' });
    await expect(zip).toBeDisabled();
    if (isMobile) await zip.tap({ force: true });
    else await page.getByRole('button', { name: 'Copy image', exact: true }).press('Tab');
    await expect(page.getByRole('tooltip', { name: 'Add another image to export a ZIP.' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('h1').click();
    if (info.project.name === 'desktop-chromium') {
      for (const width of [1440, 1280]) {
        await page.setViewportSize({ width, height: 1080 });
        await page.evaluate(() => scrollTo(0, 0));
        await expect.soft(page).toHaveScreenshot(`images-workspace-${colorScheme}-${width}.png`, { fullPage: true, animations: 'disabled', maxDiffPixelRatio: .018 });
      }
      await page.setViewportSize({ width: 1440, height: 1080 });
      const tools = page.getByRole('region', { name: 'Tools', exact: true });
      await tools.getByRole('button', { name: 'Collapse tools', exact: true }).click();
      await page.mouse.move(0, 0);
      await expect.soft(tools).toHaveScreenshot(`images-tools-collapsed-${colorScheme}.png`, {
        animations: 'disabled',
        // Windows text rasterization differs from the shared Linux baseline.
        maxDiffPixelRatio: process.platform === 'win32' ? .025 : .018,
      });
      await tools.getByRole('button', { name: 'Expand tools', exact: true }).click();
    } else {
      const cards = page.getByRole('region', { name: /^(Canvas|Tools|Files|Export)$/ });
      const position = async (name: string) => (await page.getByRole('region', { name, exact: true }).boundingBox())!.y;
      await expect(cards).toHaveCount(4);
      expect(await position('Canvas')).toBeLessThan(await position('Tools'));
      expect(await position('Tools')).toBeLessThan(await position('Files'));
      expect(await position('Files')).toBeLessThan(await position('Export'));
      await page.evaluate(() => scrollTo(0, 0));
      await expect.soft(page).toHaveScreenshot(`images-workspace-${colorScheme}.png`, { fullPage: true, animations: 'disabled', maxDiffPixelRatio: .018 });
    }
    await selectFormat(page, 'JPG');
    await page.getByRole('slider', { name: 'Quality' }).focus();
    expectContrast(await page.evaluate(() => {
      const style = (selector: string, pseudo?: string) => getComputedStyle(document.querySelector(selector)!, pseudo);
      const primary = style('.export-buttons [data-variant="default"]');
      const tab = style('.tool-bar [aria-selected="true"]');
      const category = style('.category-dropdown > button, .category-segments [aria-current="page"]');
      const selected = style('.file-row[data-selected]');
      const ratio = style('.crop-ratios [data-state="checked"]');
      const ratioText = style('.crop-ratios label:has([data-state="checked"]) > span');
      const canvas = style('.preview-stage');
      const handle = style('.crop-handle', '::after');
      const range = style('.quality-field [data-slot="slider-range"]');
      const track = style('.quality-field [data-slot="slider-track"]');
      const thumb = style('.quality-field [data-slot="slider-thumb"]');
      const surface = primary.getPropertyValue('--surface');
      return {
        'Primary text': [primary.color, primary.backgroundColor, 4.5],
        'Primary text on hover': [primary.color, primary.getPropertyValue('--accent-hover'), 4.5],
        'Primary button boundary': [primary.backgroundColor, surface, 3],
        'Active tool': [tab.color, tab.backgroundColor, 4.5],
        'Active category': [category.color, category.backgroundColor, 4.5],
        'Active ratio': [ratioText.color, ratio.backgroundColor, 4.5],
        'Selected file border': [selected.borderColor, selected.backgroundColor, 3],
        'Crop box boundary': [style('.crop-box').borderColor, canvas.backgroundColor, 3],
        'Crop handle': [handle.borderColor, handle.backgroundColor, 3],
        'Slider range': [range.backgroundColor, track.backgroundColor, 3],
        'Focus on slider': [thumb.outlineColor, surface, 3],
      } satisfies Record<string, [string, string, number]>;
    }));
    await page.getByRole('radio', { name: '1:1', exact: true }).check();
    await page.getByRole('button', { name: 'Apply crop' }).click();
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    const divider = page.getByRole('slider', { name: 'Before and after split' });
    await expect(divider).toBeVisible();
    expectContrast(await divider.evaluate(element => {
      const handle = getComputedStyle(element);
      return { 'Compare handle': [handle.color, handle.backgroundColor, 4.5] };
    }));
  });
}
