import type { Size } from './geometry';

export const positions = ['Top left', 'Top right', 'Bottom left', 'Bottom right', 'Top center', 'Bottom center'] as const;
export const styles = ['Dark pill', 'Light pill', 'Plain text with shadow'] as const;

export const defaults = {
  layout: 'side' as 'side' | 'stack' | 'grid', columns: 2, gap: 8,
  size: 'match' as 'match' | 'same', fit: 'fill' as 'fill' | 'fit',
  labels: false, captions: {} as Record<string, string>,
  position: positions[0] as typeof positions[number], style: styles[0] as typeof styles[number],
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

export function fillBounds(source: Size, box: Size) {
  const scale = Math.min(source.width / box.width, source.height / box.height);
  const width = Math.max(1, Math.round(box.width * scale));
  const height = Math.max(1, Math.round(box.height * scale));
  const left = Math.floor((source.width - width) / 2);
  const top = Math.floor((source.height - height) / 2);
  return { left, top, right: left + width, bottom: top + height };
}

export function labelLayout(box: Placement, bounds: Placement, position: Settings['position'], pill: boolean) {
  const edge = Math.min(box.width, box.height);
  const margin = edge * .04;
  const inset = pill ? .35 : 0;
  const size = Math.min(edge * .065, (box.width - margin * 2) / (bounds.width + 2 * inset));
  const padding = size * inset;
  const width = bounds.width * size + 2 * padding;
  const height = bounds.height * size + 2 * padding;
  const left = position.endsWith('left') ? margin : position.endsWith('right') ? box.width - margin - width : (box.width - width) / 2;
  const top = position.startsWith('Top') ? margin : box.height - margin - height;
  return { x: box.x + left + padding - bounds.x * size, y: box.y + top + padding - bounds.y * size,
    size, backgroundPadding: padding, backgroundRadius: height / 2 };
}

export function combineLayout(sizes: Size[], { layout, columns, gap, size }: Settings, edge = 16384) {
  const dimension = size === 'same' ? Math.min : Math.max;
  const cellW = dimension(...sizes.map(s => s.width));
  const cellH = dimension(...sizes.map(s => s.height));
  let width = cellW, height = cellH;
  let offset = 0;
  const items = sizes.map((source, i) => {
    const s = size === 'same' ? { width: cellW, height: cellH } : source;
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
  if (size === 'same' && scale < 1) {
    // Round the common tile once so adjacent cells stay identical even at the output cap.
    const across = layout === 'side' ? sizes.length : layout === 'stack' ? 1 : columns;
    const down = Math.ceil(sizes.length / across);
    const w = px(cellW), h = px(cellH), space = Math.floor(gap * scale);
    const stepX = w + space, stepY = h + space;
    if (across * stepX - space <= edge && down * stepY - space <= edge) {
      return { width: across * stepX - space, height: down * stepY - space, capped: true,
        items: sizes.map((_, i) => ({ width: w, height: h, x: i % across * stepX, y: Math.floor(i / across) * stepY })) };
    }
  }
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
