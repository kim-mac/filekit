import { expect, test } from '@playwright/test';
import sharp from 'sharp';

test('serves ICO and PNG favicons for both browser color schemes', async ({ page, request }) => {
  await page.goto('/');
  for (const path of ['/favicon.ico', '/favicon.png']) {
    expect((await request.get(path)).status()).toBe(200);
  }
  const links = page.locator('head link[rel="icon"]');
  await expect(links.and(page.locator('link:not([media])[type="image/x-icon"]'))).toHaveCount(1);
  for (const mode of ['light', 'dark']) {
    const themedLinks = links.and(page.locator(`link[media="(prefers-color-scheme: ${mode})"]`));
    await expect(themedLinks).toHaveCount(3);
    for (const link of await themedLinks.all()) {
      const href = await link.getAttribute('href');
      expect(href).toMatch(new RegExp(`^/brand/${mode}/`));
      const icon = await request.get(href!);
      expect(icon.ok()).toBe(true);
      const bytes = await icon.body();
      if (await link.getAttribute('type') === 'image/x-icon') {
        expect(bytes.readUInt16LE(0)).toBe(0);
        expect(bytes.readUInt16LE(2)).toBe(1);
        expect(bytes.readUInt16LE(4)).toBeGreaterThan(0);
      } else {
        const size = Number((await link.getAttribute('sizes'))?.split('x')[0]);
        expect([16, 32]).toContain(size);
        expect(await sharp(bytes).metadata()).toMatchObject({ format: 'png', width: size, height: size });
      }
    }
  }
});

test('serves an opaque 180×180 Apple touch icon', async ({ page, request }) => {
  await page.goto('/');
  const link = page.locator('head link[rel="apple-touch-icon"][sizes="180x180"]');
  await expect(link).toHaveAttribute('href', '/brand/apple-touch-icon.png');
  const response = await request.get((await link.getAttribute('href'))!);
  expect(response.ok()).toBe(true);
  expect(await sharp(await response.body()).metadata()).toMatchObject({ format: 'png', width: 180, height: 180, hasAlpha: false });
});

test('provides opaque maskable icons with the artwork inside the safe circle', async ({ request }) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({ display: 'standalone', theme_color: '#126c3c' });
  for (const size of [192, 512]) {
    const common = { sizes: `${size}x${size}`, type: 'image/png' };
    expect(manifest.icons).toEqual(expect.arrayContaining([
      { ...common, src: `/brand/light/icon-${size}.png`, purpose: 'any' },
      { ...common, src: `/brand/maskable-${size}.png`, purpose: 'maskable' },
    ]));
    const iconResponse = await request.get(`/brand/maskable-${size}.png`);
    expect(iconResponse.ok()).toBe(true);
    const icon = sharp(await iconResponse.body());
    expect(await icon.metadata()).toMatchObject({ format: 'png', width: size, height: size, hasAlpha: false });
    const { data, info: { channels } } = await icon.raw().toBuffer({ resolveWithObject: true });
    const background = data.subarray(0, channels);
    let furthestMarkPixel = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = (y * size + x) * channels;
        if (background.some((value, channel) => value !== data[index + channel])) {
          furthestMarkPixel = Math.max(furthestMarkPixel, Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2));
        }
      }
    }
    expect(furthestMarkPixel).toBeGreaterThan(0);
    expect(furthestMarkPixel).toBeLessThanOrEqual(size * 0.4);
  }
});
