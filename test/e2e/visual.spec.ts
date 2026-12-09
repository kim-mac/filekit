import { expect, test } from '@playwright/test';
import { waitForFonts } from './helpers';

test.skip(!process.env.CI || process.platform !== 'linux', 'Visual baselines are maintained in Linux CI');

const screens = [
  { path: '/', heading: 'FileKit.', theme: 'light', file: 'home.png' },
  { path: '/', heading: 'FileKit.', theme: 'dark', file: 'home-dark.png' },
  { path: '/images/', heading: 'Images', theme: 'light', file: 'workspace-empty.png' },
  { path: '/pdf/', heading: 'PDF', theme: 'light', file: 'pdf-empty.png' },
  { path: '/audio/', heading: 'Audio', theme: 'light', file: 'audio-empty.png' },
  { path: '/video/', heading: 'Video', theme: 'light', file: 'video-empty.png' },
] as const;

for (const { path, heading, theme, file } of screens) {
  test(`${heading} default screen in ${theme} mode`, async ({ page }) => {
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
