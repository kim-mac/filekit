import { test } from '@playwright/test';
import { waitForFonts } from './helpers';

const variant = process.env.FILEKIT_CAPTURE_VARIANT;

test('capture home and each reference page for the PR', async ({ page }) => {
  test.skip(!variant, 'One-time Linux PR screenshots');
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  for (const path of ['/', '/tools/', '/about/', '/formats/', '/privacy/', '/compare/',
    '/compare/remove-bg/', '/compare/ilovepdf/', '/compare/smallpdf/', '/compare/cloudconvert/', '/about/licenses/']) {
    await page.goto(path);
    await waitForFonts(page);
    await page.screenshot({
      path: `docs/screenshots/task-35/${variant}-${path === '/' ? 'home' : path.slice(1, -1).replace('/', '-')}.jpg`,
      animations: 'disabled', quality: 82,
    });
  }
});
