import { expect, it } from 'vitest';
import { defaultWatermark, watermarkMarkSize, watermarkPositions } from '../../lib/tools/image/watermark-options';
import { loadWatermarkLogo, loadWatermarkSettings, saveWatermarkLogo, saveWatermarkSettings } from '../../lib/tools/image/watermark-storage';

const box = { x: -100, y: -40, width: 200, height: 80 };

it.each([{ width: 800, height: 1200 }, { width: 1200, height: 800 }])('anchors the watermark in the same corner at $width × $height', size => {
  const settings = { ...defaultWatermark(), margin: 5 };
  const [position] = watermarkPositions(size, box, settings);
  expect(position).toEqual({ x: size.width - 140, y: size.height - 80 });
  expect(watermarkMarkSize(size, 12)).toBe(96);
});

it('keeps the tool usable when IndexedDB is unavailable', async () => {
  await expect(saveWatermarkLogo()).resolves.toBeUndefined();
  await expect(loadWatermarkLogo()).resolves.toBeUndefined();
});

it('repeats across every quadrant of an image', () => {
  const size = { width: 700, height: 450 };
  const settings = { ...defaultWatermark(), layout: 'tiled' as const, spacing: 10 };
  const positions = [...watermarkPositions(size, box, settings)];
  for (const x of [0, size.width]) for (const y of [0, size.height]) {
    expect(positions.some(point => Math.abs(point.x - x) < 150 && Math.abs(point.y - y) < 85)).toBe(true);
  }
  expect(positions.some(point => point.x === size.width / 2 && point.y === size.height / 2)).toBe(true);
});

it('round-trips settings and falls back to defaults when browser storage fails', () => {
  const settings = { ...defaultWatermark(), mode: 'logo' as const, rotation: -30, text: 'Local mark',
    position: { x: 34, y: 62 }, color: '#123456', outline: true, layout: 'tiled' as const };
  const data = new Map<string, string>();
  const storage = () => ({ getItem: (key: string) => data.get(key) ?? null, setItem: data.set.bind(data) });
  saveWatermarkSettings(settings, storage);
  expect(loadWatermarkSettings(storage)).toEqual(settings);
  const inaccessible = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
  expect(() => saveWatermarkSettings(settings, inaccessible)).not.toThrow();
  expect(loadWatermarkSettings(inaccessible)).toEqual(defaultWatermark());
});
