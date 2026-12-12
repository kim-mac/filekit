import { expect, test } from '@playwright/test';

const groups = ['Product', 'Popular tools', 'About', 'Contact'];

test('the shared footer renders once on each page type with crawlable links', async ({ page, request }) => {
  const footer = page.getByRole('contentinfo');
  for (const path of ['/', '/social/', '/tools/instagram-grid-maker/', '/about/']) {
    await page.goto(path);
    await expect(footer).toHaveCount(1);
    await expect(footer.getByText('File tools that run on your device. Open source.', { exact: true })).toBeVisible();
    await expect(footer.getByRole('heading')).toHaveText(groups);
    await expect(footer.getByText('Bug or feature request? Reach out on X or by email.')).toBeVisible();
    if (path.startsWith('/tools/')) await expect(page.getByRole('navigation', { name: 'Related', exact: true })).toBeVisible();
    if (path === '/social/') await expect(page.getByRole('navigation', { name: 'Social tool guides' })).toHaveCount(0);
  }
  const links = await footer.locator('a[href]').evaluateAll(nodes => nodes.map(node => [node.textContent, node.getAttribute('href')]));
  expect(links).toEqual([
    ['Tools', '/tools/'], ['Formats', '/formats/'], ['Compare', '/compare/'], ['Changelog', '/changelog/'],
    ['Compress image', '/tools/compress-image/'], ['Compress PDF', '/tools/compress-pdf/'], ['Convert audio', '/tools/convert-audio/'],
    ['Trim video', '/tools/trim-video/'], ['Social image resizer', '/tools/social-media-image-resizer/'],
    ['About', '/about/'], ['Privacy', '/privacy/'], ['Licenses', '/about/licenses/'], ['GitHub', 'https://github.com/kim-mac/filekit'],
    ['@kimwmac on X', 'https://x.com/kimwmac'], ['support@filekit.xyz', 'mailto:support@filekit.xyz'],
  ]);
  await Promise.all(links.filter(([, href]) => href?.startsWith('/')).map(async ([, href]) => {
    expect((await request.get(href!)).ok(), href!).toBe(true);
  }));
});

test('the footer puts four groups in one row on desktop and two columns on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const headings = page.getByRole('contentinfo').getByRole('heading');
  const desktop = await Promise.all((await headings.all()).map(heading => heading.boundingBox()));
  expect(new Set(desktop.map(box => box!.y)).size).toBe(1);
  expect(new Set(desktop.map(box => box!.x)).size).toBe(4);

  await page.setViewportSize({ width: 390, height: 844 });
  const [product, popular, about, contact] = await Promise.all((await headings.all()).map(heading => heading.boundingBox()));
  expect(product!.x).toBeCloseTo(about!.x, 0);
  expect(popular!.x).toBeCloseTo(contact!.x, 0);
  expect(product!.x).toBeLessThan(popular!.x);
  expect(product!.y).toBeCloseTo(popular!.y, 0);
  expect(about!.y).toBeCloseTo(contact!.y, 0);
  expect(about!.y).toBeGreaterThan(product!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
