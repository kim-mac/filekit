import { describe, expect, it, vi } from 'vitest';
import { defaultTextLayer, resizeText, snapText, textAngle, textEffectLimits, textHandleAt, textLines, textPreset } from '../../lib/tools/image/text-options';
import { createTextFontLoader } from '../../lib/workers/image/text-fonts';

describe('text layer layout', () => {
  it('aligns multiline text and keeps empty lines', () => {
    expect(textLines([80, 0, 40], 24, 'center')).toEqual([
      { x: -40, y: -24 }, { x: 0, y: 0 }, { x: -20, y: 24 },
    ]);
    expect(textLines([80, 40], 24, 'right')).toEqual([{ x: -40, y: -12 }, { x: 0, y: 12 }]);
  });

  it('snaps rotated layer bounds to an edge or center within the tolerance', () => {
    const result = snapText({ x: 22, y: 98 }, { width: 100, height: 200 },
      { width: 60, height: 40 }, 90, 4);
    expect(result).toMatchObject({ y: 100, guideX: 0, guideY: 100 });
    expect(result.x).toBeCloseTo(20);
  });

  it('rotates around the center and scales the text in proportion to the drag', () => {
    expect(textAngle({ x: 2, y: 2 }, { x: 3, y: 2 }, { x: 2, y: 3 }, 15)).toBe(105);
    expect(resizeText({ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 6, y: 8 }, 20)).toBe(40);
  });

  it('picks the nearer handle when rotate and resize touch targets overlap', () => {
    const handles = { rotate: { x: 42, y: 22 }, resize: { x: 42, y: 43 } };
    expect(textHandleAt(handles.rotate, handles)).toBe('rotate');
    expect(textHandleAt({ x: 44, y: 37 }, handles)).toBe('resize');
  });

  it('keeps preset effects within the editing limits on large text layers', () => {
    const layer = { ...defaultTextLayer, size: 8192 };
    expect(textPreset(layer, 'Neon glow').shadowBlur).toBe(textEffectLimits.shadowBlur);
    expect(textPreset(layer, 'Meme').outlineWidth).toBe(textEffectLimits.outlineWidth);
    expect(textPreset(layer, 'Caption bar').backgroundPadding).toBe(textEffectLimits.background);
  });
});

it('falls back for unavailable bundled fonts and retries the chosen font later', async () => {
  const read = vi.fn(async (source: string | Blob) => {
    if (source === '/fonts/image/Anton-Regular.ttf') throw new Error('offline');
    return new ArrayBuffer(1);
  });
  const load = createTextFontLoader(read, () => ({ label: 'fallback' }));
  await expect(load({ id: 'anton' })).resolves.toMatchObject({ fallback: true });
  await expect(load({ id: 'anton' })).resolves.toMatchObject({ fallback: true });
  expect(read.mock.calls.map(([source]) => source)).toEqual([
    '/fonts/image/Anton-Regular.ttf', '/fonts/pdf/Lato-Regular.ttf', '/fonts/image/Anton-Regular.ttf',
  ]);
});

it('reports an invalid local font without fetching its file name or silently replacing it', async () => {
  const read = vi.fn(async () => new ArrayBuffer(1));
  const load = createTextFontLoader(read, () => { throw new Error('invalid'); });
  const blob = new Blob(['broken font']);
  await expect(load({ id: 'local-font', name: 'Private font', blob })).rejects.toThrow('Could not open this font');
  expect(read).toHaveBeenCalledExactlyOnceWith(blob);
});
