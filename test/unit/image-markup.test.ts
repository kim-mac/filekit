import { expect, it } from 'vitest';
import {
  arrowHead, badgeNumbers, drawMarkup, magnifySource, markupPoints, newMarkup, numberGlyphs, resizeMarkup, smoothStroke, snapMarkup,
} from '../../lib/tools/image/markup-options';

const size = { width: 200, height: 120 };
const start = { x: 40, y: 60 };
const end = { x: 80, y: 30 };

it('keeps the drawn arrow direction when its bounds are normalized and resized', () => {
  const arrow = drawMarkup(newMarkup('arrow', 'a', size), [end, start]);
  expect(arrow.box).toEqual({ x: 40, y: 30, width: 40, height: 30 });
  expect(markupPoints(arrow)).toEqual([end, start]);
  expect(markupPoints(resizeMarkup(arrow, 80, 60, size))).toEqual([{ x: 120, y: 30 }, { x: 40, y: 90 }]);
  const wings = arrowHead({ x: 0, y: 0 }, { x: 40, y: 0 }, 10);
  expect(wings[0].x).toBeCloseTo(31.34);
  expect(wings[0].y).toBeCloseTo(5);
  expect(wings[1].y).toBeCloseTo(-5);
});

it('snaps outlines to the image center and edges, and keeps loupe resizing circular', () => {
  const box = drawMarkup(newMarkup('box', 'b', size), [start, end]);
  expect(snapMarkup({ x: 78, y: 2 }, box.box, size, 4)).toEqual({ x: 80, y: 0, guideX: 100, guideY: 0 });
  const loupe = drawMarkup(newMarkup('magnify', 'm', size), [start, end]);
  expect(loupe.box.width).toBe(loupe.box.height);
  expect(resizeMarkup(loupe, 55, 55, size).box).toMatchObject({ width: 55, height: 55 });
});

it('renumbers in insertion order after deleting a badge and preserves hidden badge numbers', () => {
  const items = [newMarkup('number', 'a', size), newMarkup('box', 'b', size),
    { ...newMarkup('number', 'c', size), hidden: true }, newMarkup('number', 'd', size)];
  expect([...badgeNumbers(items)]).toEqual([['a', 1], ['c', 2], ['d', 3]]);
  expect([...badgeNumbers(items.slice(1))]).toEqual([['c', 1], ['d', 2]]);
  const box = { x: 10, y: 20, width: 24, height: 24 };
  const ink = numberGlyphs(12, box).flat();
  expect(ink.length).toBeGreaterThan(4);
  expect(ink.every(({ x, y }) => Math.hypot(x - 22, y - 32) < 12)).toBe(true);
});

it('maps a loupe center and edge into the source at the selected zoom', () => {
  const box = { x: 40, y: 10, width: 80, height: 80 };
  const source = { x: 50, y: 100 };
  expect(magnifySource({ x: 80, y: 50 }, box, source, 2)).toEqual(source);
  expect(magnifySource({ x: 120, y: 50 }, box, source, 2)).toEqual({ x: 70, y: 100 });
  expect(magnifySource({ x: 120, y: 50 }, box, source, 4)).toEqual({ x: 60, y: 100 });
});

it('rounds a freehand bend and preserves its endpoints', () => {
  const points = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];
  const smooth = smoothStroke(points);
  expect(smooth[0]).toEqual(points[0]);
  expect(smooth.at(-1)).toEqual(points[2]);
  expect(smooth).not.toContainEqual(points[1]);
  expect(smooth.some(point => point.x < 10 && point.y > 0)).toBe(true);
});
