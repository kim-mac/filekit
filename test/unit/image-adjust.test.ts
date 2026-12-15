import { expect, it } from 'vitest';
import { adjustmentFilters, defaultAdjust, parseAdjust, presetAdjust } from '../../lib/tools/image/adjust-options';
import { adjustRaster } from '../../lib/workers/image/adjust';

function pixels(...values: number[]) {
  return { width: values.length / 4, height: 1, data: new Uint8ClampedArray(values) } as ImageData;
}

it('keeps neutral adjustments and zero strength byte-identical, including hidden RGB', () => {
  const expected = [70, 140, 210, 150, 90, 120, 220, 0];
  expect([...adjustRaster(pixels(...expected), defaultAdjust).data]).toEqual(expected);
  expect([...adjustRaster(pixels(...expected), { ...presetAdjust('Drama'), strength: 0 }).data]).toEqual(expected);
});

it.each([
  ['brightness', [64, 128, 192, 180], [96, 160, 224, 180]],
  ['contrast', [64, 128, 192, 180], [32, 128, 224, 180]],
  ['highlights', [128, 128, 128, 180], [136, 136, 136, 180]],
  ['shadows', [128, 128, 128, 180], [136, 136, 136, 180]],
  ['saturation', [100, 120, 140, 180], [91, 121, 151, 180]],
  ['warmth', [64, 128, 192, 180], [80, 128, 176, 180]],
  ['tint', [64, 128, 192, 180], [72, 112, 200, 180]],
] as const)('applies %s with the expected RGB and alpha', (key, input, expected) => {
  expect([...adjustRaster(pixels(...input), { ...defaultAdjust, [key]: 50 }).data]).toEqual(expected);
});

it('sharpens against visible neighbors and keeps transparent pixels intact', () => {
  const input = pixels(80, 80, 80, 255, 160, 160, 160, 128, 240, 240, 240, 0);
  expect([...adjustRaster(input, { ...defaultAdjust, sharpen: 100 }).data])
    .toEqual([40, 40, 40, 255, 240, 240, 240, 128, 240, 240, 240, 0]);
});

it('darkens the edges with vignette and leaves the center alone', () => {
  const input = pixels(...Array.from({ length: 5 }, () => [160, 160, 160, 255]).flat());
  const data = adjustRaster(input, { ...defaultAdjust, vignette: 100 }).data;
  expect([data[0], data[8], data[16]]).toEqual([109, 160, 109]);
});

it('uses the same seeded grain at matching normalized pixel centers', () => {
  const grain = (width: number) => adjustRaster(
    pixels(...Array.from({ length: width }, () => [128, 128, 128, 255]).flat()),
    { ...defaultAdjust, grain: 100 },
  ).data;
  expect([...grain(3)]).toEqual([107, 107, 107, 255, 160, 160, 160, 255, 134, 134, 134, 255]);
  expect(grain(3)[4]).toBe(grain(9)[16]);
});

it('provides distinct presets and blends their adjusted pixels with the current image', () => {
  expect(adjustmentFilters).toEqual(['Original', 'Vivid', 'Warm', 'Cool', 'B&W', 'Vintage', 'Fade', 'Drama', 'Invert']);
  expect(new Set(adjustmentFilters.map(filter =>
    JSON.stringify(adjustRaster(pixels(20, 80, 170, 255), presetAdjust(filter)).data))).size).toBe(9);
  expect(presetAdjust('Original')).toEqual(defaultAdjust);
  const bw = presetAdjust('B&W');
  expect(bw).toMatchObject({ saturation: -100, strength: 100 });
  expect([...adjustRaster(pixels(100, 120, 140, 180), bw).data]).toEqual([117, 117, 117, 180]);
  expect([...adjustRaster(pixels(100, 120, 140, 180), { ...bw, strength: 50 }).data]).toEqual([109, 119, 129, 180]);
});

it.each([
  [0, [20, 80, 170, 127]],
  [25, [74, 104, 149, 127]],
  [50, [128, 128, 128, 127]],
  [100, [235, 175, 85, 127]],
] as const)('blends Invert at %i percent in preview and in place', (strength, expected) => {
  const frame = pixels(20, 80, 170, 127);
  const options = parseAdjust({ ...presetAdjust('Invert'), strength });
  expect([...adjustRaster(frame, options, pixels(0, 0, 0, 0)).data]).toEqual(expected);
  expect([...adjustRaster(frame, options).data]).toEqual(expected);
});

it('inverts hidden RGB without making transparent pixels visible', () => {
  expect([...adjustRaster(pixels(255, 10, 25, 0), presetAdjust('Invert')).data]).toEqual([0, 245, 230, 0]);
});

it('parses history values and bounds every slider', () => {
  expect(parseAdjust({ filter: 'unknown', brightness: 200, grain: -20, tint: NaN, strength: 41.7 }))
    .toEqual({ ...defaultAdjust, brightness: 100, strength: 42 });
});
