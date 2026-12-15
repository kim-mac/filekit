import { expect, test } from 'vitest';
import sitemap from '../../app/sitemap';
import { knownPages } from '../../lib/launch/discovery';
import { searchEntries, taskPages, toolHref } from '../../lib/launch/catalog';
import { absolute, categoryMetadata } from '../../lib/launch/metadata';
import { carouselCount, fillBounds, fitPlacement, gridSlices, slices } from '../../lib/social/layout';
import { defaultSocialOptions, parseSocialOptions, socialComposition } from '../../lib/social/options';
import { instagramTileSizes, postCardSizes, socialPresets, type Platform } from '../../lib/social/presets';
import { savePlatform, socialSelection } from '../../lib/social/selection';
import { socialTools } from '../../lib/tools/social';

test('every size preset and safe zone is valid and registered on its platform', async () => {
  for (const [platform, presets] of Object.entries(socialPresets)) {
    const registry = socialTools[platform as Platform];
    expect(registry.list().map(({ id }) => id)).toEqual(presets.map(({ id }) => id));
    expect(new Set(presets.map(({ id }) => id)).size).toBe(presets.length);
    for (const preset of presets) {
      const options = defaultSocialOptions(preset);
      expect(parseSocialOptions(preset, options)).toEqual(options);
      await expect(registry.get(preset.id).apply(undefined, options)).resolves.toEqual({ tool: preset, options });
      if (preset.kind !== 'size') continue;
      expect(Number.isSafeInteger(preset.width) && preset.width > 0).toBe(true);
      expect(Number.isSafeInteger(preset.height) && preset.height > 0).toBe(true);
      expect(preset.zones.length).toBeGreaterThan(0);
      for (const zone of preset.zones) {
        if (zone.kind === 'circle') expect(preset.width).toBe(preset.height);
        else {
          expect(Math.min(zone.x, zone.y)).toBeGreaterThanOrEqual(0);
          expect(Math.min(zone.width, zone.height)).toBeGreaterThan(0);
          expect(Math.max(zone.x + zone.width, zone.y + zone.height)).toBeLessThanOrEqual(1.000001);
        }
      }
    }
  }
  for (const size of [...Object.values(instagramTileSizes), ...Object.values(postCardSizes)]) {
    expect([size.width, size.height].every(value => Number.isSafeInteger(value) && value > 0)).toBe(true);
  }
});

test('Fill crops along either axis and Fit keeps the entire image', () => {
  const wide = { width: 1200, height: 600 };
  const tall = { width: 600, height: 1200 };
  const square = { width: 300, height: 300 };
  expect(fillBounds(wide, square, { x: 1, y: .5 })).toEqual({ left: .5, right: 1, top: 0, bottom: 1 });
  expect(fillBounds(tall, square, { x: .5, y: 0 })).toEqual({ left: 0, right: 1, top: 0, bottom: .5 });
  expect(fitPlacement(wide, square)).toEqual({ width: 300, height: 150, x: 0, y: 75 });
  expect(fitPlacement(tall, square)).toEqual({ width: 150, height: 300, x: 75, y: 0 });
});

test.each([1, 2, 3])('the 3 × %i grid is numbered bottom-right first', rows => {
  for (const tile of Object.values(instagramTileSizes)) {
    const plan = gridSlices(rows, tile);
    expect(plan).toHaveLength(3 * rows);
    for (const [index, piece] of plan.entries()) {
      expect(piece).toEqual({ ...tile, number: index + 1, x: (2 - index % 3) * tile.width,
        y: (rows - 1 - Math.floor(index / 3)) * tile.height });
    }
  }
});

test('auto carousel count rounds to the nearest slide and clamps to 2–10', () => {
  const tile = instagramTileSizes.portrait;
  const source = { width: 4230, height: 1350 };
  expect(carouselCount(source, tile)).toBe(4);
  expect(carouselCount({ width: 400, height: 800 }, tile)).toBe(2);
  expect(carouselCount({ width: 14000, height: 800 }, tile)).toBe(10);
  const tool = socialPresets.instagram.find(({ id }) => id === 'carousel-split')!;
  const layout = socialComposition(tool, defaultSocialOptions(tool), source);
  expect(layout).toMatchObject({ columns: 4, rows: 1, width: 4320, height: 1350 });
  expect(slices(layout.columns, 1, tile)).toEqual([0, 1, 2, 3].map(index => ({ ...tile, x: index * 1080, y: 0, number: index + 1 })));
});

test('platform choice persists, deep links take priority, and storage errors fall back', () => {
  const stored = new Map<string, string>();
  const storage = () => ({ getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } });
  expect(socialSelection('', undefined, storage)).toEqual({ platform: 'x', tool: 'post-image' });
  savePlatform('youtube', storage);
  expect(socialSelection('', undefined, storage)).toEqual({ platform: 'youtube', tool: 'thumbnail' });
  expect(socialSelection('?platform=instagram&tool=split-grid', undefined, storage)).toEqual({ platform: 'instagram', tool: 'split-grid' });
  expect(socialSelection('?platform=instagram&tool=header', undefined, storage)).toEqual({ platform: 'instagram', tool: 'square-post' });
  const blocked = () => { throw new Error('Storage unavailable'); };
  expect(() => savePlatform('facebook', blocked)).not.toThrow();
  expect(socialSelection('', undefined, blocked)).toEqual({ platform: 'x', tool: 'post-image' });
  expect(socialSelection('?platform=x&tool=post-card', undefined, blocked)).toEqual({ platform: 'x', tool: 'post-card' });
});

test('Social and its guides have unique metadata and appear in the sitemap and search', () => {
  const pages = taskPages.filter(({ workspace }) => workspace.category === 'social');
  expect(pages).toHaveLength(6);
  const paths = ['/social/', ...pages.map(({ slug }) => toolHref(slug))];
  for (const path of paths) {
    expect(knownPages).toContain(path);
    expect(sitemap().find(({ url }) => url === absolute(path))?.lastModified).toBe(['/social/', '/tools/instagram-grid-maker/', '/tools/image-splitter/'].includes(path) ? '2026-12-15' : '2026-12-13');
    expect(searchEntries.some(entry => entry.href === path)).toBe(true);
  }
  for (const field of ['title', 'description'] as const) {
    expect(new Set([categoryMetadata.social[field], ...pages.map(page => page[field])]).size).toBe(7);
  }
});
