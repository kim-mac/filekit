import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { fixturePath } from './helpers';

const categories = [
  { path: 'images', file: 'transparent.png', picker: 'Image files', label: 'Output format', next: 'JPG (JPEG)' },
  { path: 'audio', file: 'audio/tone.wav', picker: 'Audio and video files', label: 'Output format', next: 'MP3' },
  { path: 'video', file: 'video/bars.mp4', picker: 'Video files', label: 'Format', next: 'MP4 (H.264 + AAC)' },
] as const;

for (const { path, file, picker, label, next } of categories) {
  test(`${path} export dropdown opens on touch and commits one choice`, async ({ page, isMobile }, info) => {
    test.skip(!['desktop-chromium', 'android-chromium'].includes(info.project.name), 'Shared dropdown on desktop and touch');
    await page.goto(`/${path}/`);
    await page.getByLabel(picker, { exact: true }).setInputFiles(fixturePath(file));
    if (path === 'audio') await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
    const trigger = page.getByRole('combobox', { name: label, exact: true });
    await expect(trigger).toBeEnabled();
    if (isMobile) await trigger.tap();
    else await trigger.click();
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    const option = list.getByRole('option', { name: next, exact: true });
    if (isMobile) await option.tap();
    else await option.click();
    await expect(list).toBeHidden();
    await expect(trigger).toHaveText(next);
  });
}

test('keyboard type-ahead and pointer hover share one select highlight', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Keyboard, hover, and axe with an open dropdown');
  await page.goto('/images/');
  await page.getByLabel('Image files').setInputFiles(fixturePath('transparent.png'));
  const trigger = page.getByRole('combobox', { name: 'Output format' });
  await expect(trigger).toBeEnabled();
  await trigger.press('Enter');
  const list = page.getByRole('listbox');
  const highlighted = list.locator('[data-highlighted]');
  const checked = list.locator('[data-state="checked"]');
  await expect(checked.locator('.select-check')).toBeVisible();
  await page.keyboard.press('w');
  await expect(highlighted).toHaveText('WebP');
  await expect(checked).toHaveText(/Keep original/);
  await expect(checked).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const avif = list.getByRole('option', { name: 'AVIF', exact: true });
  await avif.hover();
  await expect(highlighted).toHaveText('AVIF');
  const { violations } = await new AxeBuilder({ page }).setLegacyMode().analyze();
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
  await page.keyboard.press('ArrowDown');
  await expect(highlighted).toHaveText('GIF');
  await page.keyboard.press('Enter');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText('GIF');
  await expect(page.getByRole('heading', { name: 'Private image tools', exact: true })).toBeVisible();
  await trigger.press('ArrowDown');
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('audio export dropdown remains clickable when the workspace reflows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/audio/');
  await page.getByLabel('Audio and video files').setInputFiles(fixturePath('audio/tone.wav'));
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  const trigger = page.getByRole('combobox', { name: 'Output format', exact: true });
  await trigger.click();
  const menu = page.getByRole('listbox');
  await expect(menu).toBeInViewport();
  // Simulate the settings card growing when controls finish loading.
  await page.addStyleTag({ content: '.workspace-sidebar .settings-panel { min-height: 1100px; }' });
  const mp3 = menu.getByRole('option', { name: 'MP3', exact: true });
  await expect(mp3).toBeInViewport();
  await mp3.click();
  await expect(trigger).toHaveText('MP3');
});
