import { expect, it } from 'vitest';
import { beautifyLayout, defaultBeautify, type BeautifyOptions } from '../../lib/tools/image/beautify-options';
import { abstractShapes } from '../../lib/workers/image/beautify-background';

it.each<[BeautifyOptions['canvas'], number, number]>([
  ['auto', 496, 296], ['x', 1600, 900], ['square', 1080, 1080],
  ['portrait', 1080, 1350], ['story', 1080, 1920], ['custom', 600, 400],
])('centers an aspect-preserving image on the %s canvas', (canvas, width, height) => {
  const layout = beautifyLayout({ width: 400, height: 200 }, {
    ...defaultBeautify, canvas, customWidth: 600, customHeight: 400, scale: 1,
  });
  expect(layout.size).toEqual({ width, height });
  expect(layout.image.x * 2 + layout.image.width).toBeCloseTo(width);
  expect(layout.image.y * 2 + layout.image.height).toBeCloseTo(height);
  expect(layout.image.width / layout.image.height).toBeCloseTo(2);
  expect(layout.image.x).toBeGreaterThanOrEqual(48);
  expect(layout.image.y).toBeGreaterThanOrEqual(48);
});

it('clamps padding and corner radius on a small custom canvas', () => {
  const layout = beautifyLayout({ width: 40, height: 20 }, {
    ...defaultBeautify, canvas: 'custom', customWidth: 30, customHeight: 20, radius: 128, scale: 1,
  });
  expect(layout.image.width).toBeGreaterThanOrEqual(1);
  expect(layout.radius).toBeCloseTo(layout.image.height / 2);
});

it('preserves a 4K screenshot at desktop 2× and caps mobile output', () => {
  const source = { width: 3840, height: 2160 };
  const desktop = beautifyLayout(source, defaultBeautify);
  expect(desktop.size).toEqual({ width: 7872, height: 4512 });
  const mobile = beautifyLayout(source, defaultBeautify, true);
  expect(mobile.limited).toBe(true);
  expect(mobile.size.width * mobile.size.height).toBeLessThanOrEqual(16_000_000);
});

it('produces stable abstract artwork for a seed and new artwork after a shuffle', () => {
  expect(abstractShapes(36)).toEqual(abstractShapes(36));
  expect(abstractShapes(37)).not.toEqual(abstractShapes(36));
  expect(abstractShapes(36)).toHaveLength(4);
});
