import type { Size } from './geometry';

export const defaults = {
  layout: 'side' as 'side' | 'stack' | 'grid', columns: 2, gap: 8,
  transparent: true, color: '#ffffff', padding: 0, radius: 0,
};
export type Settings = typeof defaults;
export type Placement = Size & { x: number; y: number };

export function contain(size: Size, width: number, height: number, x = 0, y = 0): Placement {
  const scale = Math.min(width / size.width, height / size.height);
  const w = Math.max(1, Math.round(size.width * scale));
  const h = Math.max(1, Math.round(size.height * scale));
  return { width: w, height: h, x: Number.isFinite(width) ? x + Math.floor((width - w) / 2) : x,
    y: Number.isFinite(height) ? y + Math.floor((height - h) / 2) : y };
}

export function combineLayout(sizes: Size[], { layout, columns, gap }: Settings, edge = 16384) {
  const cellW = Math.max(...sizes.map(s => s.width));
  const cellH = Math.max(...sizes.map(s => s.height));
  let width = cellW, height = cellH;
  let offset = 0;
  const items = sizes.map((s, i) => {
    if (layout === 'grid') {
      const rows = Math.ceil(sizes.length / columns);
      width = columns * (cellW + gap) - gap;
      height = rows * (cellH + gap) - gap;
      return contain(s, cellW, cellH, i % columns * (cellW + gap), Math.floor(i / columns) * (cellH + gap));
    }
    const side = layout === 'side';
    const item = side ? contain(s, Infinity, cellH, offset) : contain(s, cellW, Infinity, 0, offset);
    offset += (side ? item.width : item.height) + gap;
    if (side) width = offset - gap;
    else height = offset - gap;
    return item;
  });
  const scale = Math.min(1, edge / Math.max(width, height), Math.sqrt(100_000_000 / (width * height)));
  const px = (n: number) => Math.max(1, Math.floor(n * scale));
  const output = { width: px(width), height: px(height) };
  // Scale shared boundaries together so a zero gap never leaves a seam.
  const itemsScaled = items.map(item => {
    const x = Math.min(output.width - 1, Math.floor(item.x * scale));
    const y = Math.min(output.height - 1, Math.floor(item.y * scale));
    return { x, y, width: Math.max(1, px(item.x + item.width) - x),
      height: Math.max(1, px(item.y + item.height) - y) };
  });
  return { ...output, capped: scale < 1, items: itemsScaled };
}
