import { describe, expect, it } from 'vitest';
import { imagePlacement, mapImageMask, parseRanges, pixelDimensions, splitGroups } from '../../lib/tools/pdf/layout';
import { applyPageOperation, editorPages, pdfPages, replayPages } from '../../lib/tools/pdf/pages';

describe('PDF page plans', () => {
  it('keeps page identity and lineage when reopening a materialized editor PDF', () => {
    const [first, second] = pdfPages('source', 2);
    const edited = editorPages('snapshot', [{ ...second, rotation: 270 }, first, { ...first, id: 'copy' }]);
    expect(edited.map(page => [page.id, page.rotation])).toEqual([[second.id, 0], [first.id, 0], ['copy', 0]]);
    expect(edited[1]).toMatchObject({ source: 'snapshot', index: 1, lineage: { source: 'source', index: 0 } });
    expect(edited[2]).toMatchObject({ source: 'snapshot', index: 2, lineage: { source: 'source', index: 0 } });
    const commands = [
      { toolId: 'edit', options: { kind: 'editor', source: 'snapshot', pages: edited } },
      { toolId: 'organize', options: { kind: 'rotate', ids: ['copy'], clockwise: 90 } },
      { toolId: 'organize', options: { kind: 'delete', ids: [first.id] } },
    ];
    expect(replayPages([first, second], commands)).toEqual([edited[0], { ...edited[2], rotation: 90 }]);
    expect(replayPages([first, second], [])).toEqual([first, second]);
  });

  it('maps redaction bounds to the corresponding pixels in another image placement', () => {
    const original = { size: 'fit', margin: 0, orientation: 'auto' } as const;
    const copy = { size: 'letter', margin: 36, orientation: 'landscape' } as const;
    const size = { width: 120, height: 60 };
    expect(mapImageMask({ x: 20, y: 10, width: 40, height: 25 }, size, original, copy))
      .toEqual({ x: 156, y: 186, width: 240, height: 150 });
    expect(mapImageMask({ x: 10, y: 10, width: 12, height: 15 }, size, copy, original)).toBeUndefined();
  });
  it('keeps stable source references across move, rotate, duplicate, delete and insert', () => {
    const original = pdfPages('a', 3);
    const [first, second, third] = original;
    let pages = applyPageOperation(original, { kind: 'move', ids: [first.id], target: third.id, after: true });
    pages = applyPageOperation(pages, { kind: 'rotate', ids: [second.id], clockwise: -90 });
    pages = applyPageOperation(pages, { kind: 'duplicate', ids: [second.id], newIds: ['copy'] });
    pages = applyPageOperation(pages, { kind: 'delete', ids: [third.id] });
    pages = applyPageOperation(pages, { kind: 'insert', after: 'copy', pages: pdfPages('b', 1) });
    expect(pages.map(page => [page.id, page.kind === 'pdf' && page.index, page.rotation])).toEqual([
      [second.id, 1, 270], ['copy', 1, 270], ['b:0', 0, 0], [first.id, 0, 0],
    ]);
    expect(original.map(page => page.rotation)).toEqual([0, 0, 0]);
  });

  it('parses one-based ranges and keeps each split group in the requested order', () => {
    expect(parseRanges('1-3, 5, 8 - 10', 10)).toEqual([[0, 1, 2], [4], [7, 8, 9]]);
    expect(splitGroups(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
    for (const input of ['', '0-3', '3-1', '1,', '1–11', '3.5']) {
      expect(() => parseRanges(input, 10)).toThrow();
    }
  });

  it('calculates image margins and PDF raster dimensions in physical units', () => {
    expect(imagePlacement(120, 60, { size: 'fit', orientation: 'auto', margin: 12 })).toEqual({
      width: 144, height: 84, imageWidth: 120, imageHeight: 60,
    });
    expect(imagePlacement(120, 60, { size: 'letter', orientation: 'landscape', margin: 36 })).toEqual({
      width: 792, height: 612, imageWidth: 720, imageHeight: 360,
    });
    expect(pixelDimensions({ width: 612, height: 792 }, 300, false)).toEqual({
      width: 2550, height: 3300, scale: 300 / 72, limited: false,
    });
    expect(pixelDimensions({ width: 2000, height: 2000 }, 300, true)).toMatchObject({
      width: 4000, height: 4000, limited: true,
    });
  });
});
