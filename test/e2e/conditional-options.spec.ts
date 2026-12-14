import { expect, test, type Page } from '@playwright/test';
import { fileRow, fixturePath, openImageWorkspace, pick, toolTab, waitForImage } from './helpers';

async function choose(page: Page, label: string, option: string) {
  const trigger = page.getByRole('combobox', { name: label, exact: true });
  await trigger.click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('Resize presets set sizes for common uses and can halve the original proportions', async ({ page }) => {
  await openImageWorkspace(page);
  await pick(page, 'transparent.png');
  await waitForImage(page, 'transparent.png');
  await toolTab(page, 'Resize').click();
  await expect(page.getByText(/pixel dimensions for social posts, upload limits/)).toBeVisible();
  const dimensions = page.getByLabel('Resulting dimensions', { exact: true });
  for (const [preset, size] of [
    ['Instagram post (1080 × 1080)', '1,080 × 1,080 px'],
    ['Instagram Story (1080 × 1920)', '1,080 × 1,920 px'],
    ['HD (1920 × 1080)', '1,920 × 1,080 px'],
    ['Profile picture (512 × 512)', '512 × 512 px'],
    ['Half size (50%)', '48 × 32 px'],
  ]) {
    await choose(page, 'Preset', preset);
    await expect(dimensions).toHaveText(size);
  }
});

test('Audio shows settings for the active level adjustment and export format', async ({ page }) => {
  await page.goto('/audio/');
  const card = page.getByRole('region', { name: 'Export', exact: true });
  const bitrate = card.getByRole('combobox', { name: 'Bitrate', exact: true });
  const variable = card.getByRole('checkbox', { name: 'Variable bitrate' });
  await expect(bitrate).toBeHidden();
  await expect(variable).toBeHidden();
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/tone.wav'));
  await expect(card.getByRole('button', { name: 'Export audio', exact: true })).toBeEnabled();
  await choose(page, 'Output format', 'MP3');
  await expect(bitrate).toBeVisible();
  await expect(variable).toBeVisible();
  await choose(page, 'Output format', 'WAV');
  await expect(bitrate).toBeHidden();
  await expect(variable).toBeHidden();
  await toolTab(page, 'Volume').click();
  const gain = page.getByRole('spinbutton', { name: 'Gain (dB)' });
  const peak = page.getByRole('spinbutton', { name: 'Peak target (dBFS)' });
  const loudness = page.getByRole('combobox', { name: 'Loudness target' });
  await expect(gain).toBeVisible();
  await expect(peak).toBeHidden();
  await choose(page, 'Volume adjustment', 'Normalize peak');
  await expect(peak).toBeVisible();
  await expect(gain).toBeHidden();
  await expect(loudness).toBeHidden();
  await choose(page, 'Volume adjustment', 'Normalize loudness');
  await expect(loudness).toBeVisible();
  await expect(peak).toBeHidden();
});

test('PDF shows settings for the active split method and document format', async ({ page }) => {
  const exportCard = page.getByRole('region', { name: 'Export', exact: true });
  const flatten = exportCard.getByRole('checkbox', { name: 'Make fields non-editable', exact: true });
  await page.goto('/pdf/');
  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/mixed.pdf'));
  await expect(page.getByRole('button', { name: 'Export PDF', exact: true })).toBeEnabled();
  await expect(flatten).toBeHidden();
  await toolTab(page, 'Split / extract').click();
  const ranges = page.getByRole('textbox', { name: 'Page ranges' });
  const count = page.getByRole('spinbutton', { name: 'Pages per PDF' });
  await expect(ranges).toBeHidden();
  await expect(count).toBeHidden();
  await choose(page, 'Split method', 'Split by ranges');
  await expect(ranges).toBeVisible();
  await choose(page, 'Split method', 'Split every N pages');
  await expect(ranges).toBeHidden();
  await expect(count).toBeVisible();

  await toolTab(page, 'Convert').click();
  const layout = page.getByRole('combobox', { name: 'Word layout' });
  const pageBreaks = page.getByRole('checkbox', { name: 'Include page breaks' });
  const text = page.getByRole('checkbox', { name: 'Include text below each page image' });
  await expect(layout).toBeHidden();
  await expect(pageBreaks).toBeVisible();
  await choose(page, 'Output format', 'Word (.docx)');
  await expect(layout).toBeVisible();
  await expect(pageBreaks).toBeHidden();
  await expect(text).toBeHidden();
  await choose(page, 'Word layout', 'Exact look');
  await expect(text).toBeVisible();

  await page.getByLabel('PDF and image files').setInputFiles(fixturePath('pdf/form.pdf'));
  await fileRow(page, 'form.pdf').locator('.select-file').click();
  await expect(flatten).toBeVisible();
});

test('Video shows interval and custom crop settings after the matching choice', async ({ page }) => {
  await page.goto('/video/');
  await page.getByLabel('Video files').setInputFiles(fixturePath('video/bars.mp4'));
  await expect(page.getByRole('button', { name: 'Export video', exact: true })).toBeEnabled();
  await toolTab(page, 'Extract frames').click();
  const interval = page.getByRole('spinbutton', { name: 'Interval (seconds)' });
  await expect(interval).toBeHidden();
  await choose(page, 'Frames to save', 'Every N seconds (ZIP)');
  await expect(interval).toBeVisible();
  await choose(page, 'Frames to save', 'Current frame');
  await expect(interval).toBeHidden();

  await toolTab(page, 'Crop & rotate').click();
  const width = page.getByRole('spinbutton', { name: 'Width (%)' });
  await expect(width).toBeVisible();
  await choose(page, 'Crop shape', '1:1 Square');
  await expect(width).toBeHidden();
  await choose(page, 'Crop shape', 'Free crop');
  await expect(width).toBeVisible();

  await toolTab(page, 'Resize & compress').click();
  const resize = page.getByRole('tabpanel', { name: 'Resize & compress' });
  const target = resize.getByRole('spinbutton', { name: 'Target file size (MB)' });
  const quality = resize.getByRole('combobox', { name: 'Quality', exact: true });
  await expect(quality).toBeVisible();
  await target.fill('0.1');
  await expect(quality).toBeHidden();
  await target.fill('0');
  await expect(quality).toBeVisible();
});
