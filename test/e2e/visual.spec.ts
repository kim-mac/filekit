import { expect, test } from '@playwright/test';
import { waitForFonts } from './helpers';

test.skip(!process.env.CI || process.platform !== 'linux', 'Visual baselines are maintained in Linux CI');

const screens = [
  { path: '/', heading: 'File tools that run on your device.', theme: 'light', file: 'home.png' },
  { path: '/', heading: 'File tools that run on your device.', theme: 'dark', file: 'home-dark.png' },
  { path: '/images/', heading: 'Private image tools', theme: 'light', file: 'workspace-empty.png' },
  { path: '/pdf/', heading: 'Private PDF tools', theme: 'light', file: 'pdf-empty.png' },
  { path: '/audio/', heading: 'Private audio tools', theme: 'light', file: 'audio-empty.png' },
  { path: '/video/', heading: 'Private video tools', theme: 'light', file: 'video-empty.png' },
] as const;

for (const { path, heading, theme, file } of screens) {
  test(`${heading} default screen in ${theme} mode`, { tag: path === '/' ? '@home' : '@workspace' }, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible();
    if (path !== '/') await expect(page.getByRole('button', { name: /^Export (image|PDF|audio|video)$/, exact: true })).toBeDisabled();
    await waitForFonts(page);
    await expect(page).toHaveScreenshot(file, {
      fullPage: true, animations: 'disabled', maxDiffPixelRatio: 0.04,
    });
  });
}
