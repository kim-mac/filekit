import { expect, test } from '@playwright/test';
import { comparisons } from '../../lib/launch/comparisons';
import { waitForFonts } from './helpers';

const pages = [
  ['/tools/', 'FileKit tools'],
  ['/about/', 'About FileKit'],
  ['/formats/', 'Supported formats and limits'],
  ['/privacy/', 'FileKit privacy'],
  ['/changelog/', 'FileKit changelog'],
  ['/compare/', 'Compare web file tools'],
  ...Object.entries(comparisons).map(([slug, { name }]) => [`/compare/${slug}/`, `FileKit vs ${name}`]),
  ['/about/licenses/', 'Licenses'],
];

test('publishes a concise title and description for each comparison', async ({ page }) => {
  for (const [slug, comparison] of Object.entries(comparisons)) {
    await page.goto('/compare/' + slug + '/');
    const title = 'FileKit vs ' + comparison.name + ': ' + comparison.difference + ' (Free, No Upload)';
    expect(title.length).toBeLessThanOrEqual(60);
    expect(comparison.description.length).toBeLessThanOrEqual(160);
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', comparison.description);
  }
});

test('About and Privacy show the support address, and About uses the project name', async ({ page }) => {
  await page.goto('/about/');
  const about = page.getByRole('main');
  await expect(about.getByRole('link', { name: '@kimwmac on X' })).toHaveAttribute('href', 'https://x.com/kimwmac');
  await expect(about.getByRole('link', { name: 'support@filekit.xyz' })).toHaveAttribute('href', 'mailto:support@filekit.xyz');
  await expect(about.getByRole('link', { name: 'FileKit on GitHub' })).toHaveAttribute('href', 'https://github.com/kim-mac/filekit');
  await expect(about).not.toContainText(/\bKim\b/i);
  const descriptions = await page.locator('meta[name="description"], meta[property="og:description"]').evaluateAll(
    nodes => nodes.map(node => node.getAttribute('content')),
  );
  for (const description of descriptions) expect(description).not.toMatch(/\bKim\b/i);
  await page.goto('/privacy/');
  await expect(page.getByRole('main').getByRole('link', { name: 'support@filekit.xyz' }))
    .toHaveAttribute('href', 'mailto:support@filekit.xyz');
  await expect(page.locator('main ol li')).toHaveCount(4);
});

for (const [path, title] of pages) {
  test(`${path} fits desktop and mobile widths`, async ({ page }, { project }) => {
    test.skip(!['desktop-chromium', 'android-chromium', 'iphone-webkit'].includes(project.name), 'Representative desktop and mobile layouts');
    const mobile = project.name !== 'desktop-chromium';
    await page.setViewportSize({ width: mobile ? 360 : 1280, height: 800 });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      await waitForFonts(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(mobile ? 360 : 1280);
    }
    if (mobile && ['/formats/', '/compare/', '/about/licenses/'].some(prefix => path.startsWith(prefix))) {
      const table = page.getByRole('table').first();
      expect(await table.evaluate(element => {
        const scroller = element.parentElement!;
        return getComputedStyle(scroller).overflowX === 'auto' && scroller.scrollWidth > scroller.clientWidth;
      })).toBe(true);
    }
  });
}

test('guide headings align with the embedded workspace', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.goto('/tools/png-to-jpg/');
  await expect(page.getByRole('button', { name: /Drop images here/ })).toBeVisible();
  await waitForFonts(page);
  const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
  const editor = await page.locator('.workspace').boundingBox();
  expect(heading).toMatchObject({ x: editor!.x, width: editor!.width });
});
