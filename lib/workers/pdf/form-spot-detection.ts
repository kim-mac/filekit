import type { FormSpot } from '../../tools/pdf/form-spots';
import type { Box, Point } from '../../tools/pdf/overlay';

export interface Edge { fixed: number; start: number; end: number }
export interface SpotGeometry {
  horizontal: Edge[];
  vertical: Edge[];
  toggles: FormSpot[];
  underscores: Edge[];
  text: Box[];
}

interface Raster {
  width: number;
  height: number;
  pixels: Uint8Array;
}

function scanGeometry({ width, height, pixels }: Raster, scale: number, geometry: SpotGeometry) {
  const visited = pixels.slice();
  const queue = new Int32Array(pixels.length);
  // Outlined controls form closed connected components. A checkbox has ink
  // at the corners of its bounds, while an empty radio has clean corners.
  for (let i = 0; i < visited.length; i++) {
    if (!visited[i]) continue;
    let xmin = i % width, xmax = xmin, ymin = Math.floor(i / width), ymax = ymin;
    let end = 1;
    queue[0] = i;
    visited[i] = 0;
    for (let start = 0; start < end; start++) {
      const index = queue[start];
      const x = index % width, y = Math.floor(index / width);
      xmin = Math.min(xmin, x); xmax = Math.max(xmax, x);
      ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
      for (let dy = Math.max(-1, -y); dy <= Math.min(1, height - 1 - y); dy++) {
        for (let dx = Math.max(-1, -x); dx <= Math.min(1, width - 1 - x); dx++) {
          const next = index + dy * width + dx;
          if (!visited[next]) continue;
          visited[next] = 0;
          queue[end++] = next;
        }
      }
    }
    const w = (xmax - xmin + 1) / scale, h = (ymax - ymin + 1) / scale;
    if (!toggleSize(w, h)) continue;
    const corner = (x: number, y: number, dx: number, dy: number) =>
      [0, 1].some(a => [0, 1].some(b => pixels[(y + b * dy) * width + x + a * dx]));
    const corners = [corner(xmin, ymin, 1, 1), corner(xmax, ymin, -1, 1),
      corner(xmin, ymax, 1, -1), corner(xmax, ymax, -1, -1)].filter(Boolean).length;
    if (corners === 0 || corners >= 3) geometry.toggles.push({
      kind: corners ? 'checkbox' : 'radio', box: { x: xmin / scale, y: ymin / scale, width: w, height: h },
    });
  }

  function strokes(rows: number, columns: number, transpose: boolean, minimum: number) {
    const edges: Edge[] = [];
    for (let row = 0; row < rows; row++) {
      let start = -1;
      for (let column = 0; column <= columns; column++) {
        const ink = column < columns && pixels[transpose ? column * width + row : row * width + column];
        if (ink) {
          if (start === -1) start = column;
        } else if (start !== -1) {
          if (column - start >= minimum * scale) edges.push({ fixed: row / scale, start: start / scale, end: (column - 1) / scale });
          start = -1;
        }
      }
    }
    return edges;
  }
  geometry.horizontal.push(...strokes(height, width, false, 25));
  geometry.vertical.push(...strokes(width, height, true, 7));
}

export function toggleSize(width: number, height: number) {
  return Math.min(width, height) >= 7.5 && Math.max(width, height) <= 24 &&
    Math.abs(width - height) <= Math.max(width, height) * .2;
}

function uniqueEdges(edges: Edge[]) {
  const sorted = edges.sort((a, b) => a.fixed - b.fixed || a.start - b.start);
  const merged: Edge[] = [];
  for (const edge of sorted) {
    const match = merged.findLast(candidate => Math.abs(candidate.fixed - edge.fixed) <= 1.2 &&
      candidate.end >= edge.start - 1.2 && edge.end >= candidate.start - 1.2);
    if (match) {
      match.start = Math.min(match.start, edge.start);
      match.end = Math.max(match.end, edge.end);
    } else merged.push({ ...edge });
  }
  return merged;
}

function overlaps(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function boundsOf(points: Point[]): Box {
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function addPath(geometry: SpotGeometry, points: Point[], curves: number, closed: boolean, lightFill: boolean) {
  const box = boundsOf(points);
  const first = points[0], last = points[points.length - 1];
  if (toggleSize(box.width, box.height) && (closed || Math.hypot(first.x - last.x, first.y - last.y) < .4)) {
    if (curves === 12 && points.length <= 14) geometry.toggles.push({ kind: 'radio', box });
    else if (!curves && points.length >= 4 && points.length <= 5) geometry.toggles.push({ kind: 'checkbox', box });
  }
  if (curves || lightFill) return;
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (Math.abs(a.y - b.y) < .3 && Math.abs(a.x - b.x) >= 25) {
      geometry.horizontal.push({ fixed: (a.y + b.y) / 2, start: Math.min(a.x, b.x), end: Math.max(a.x, b.x) });
    }
    if (Math.abs(a.x - b.x) < .3 && Math.abs(a.y - b.y) >= 7) {
      geometry.vertical.push({ fixed: (a.x + b.x) / 2, start: Math.min(a.y, b.y), end: Math.max(a.y, b.y) });
    }
  }
}

export function detectFormSpots(geometry: SpotGeometry, raster: Raster, scale: number, scanned: boolean): FormSpot[] {
  if (scanned) scanGeometry(raster, scale, geometry);
  if (geometry.horizontal.length > 900 || geometry.vertical.length > 1300 || geometry.toggles.length > 450) return [];
  const { width, height, pixels } = raster;
  const ink = ({ x, y, width: w, height: h }: Box) => {
    let count = 0;
    for (let j = Math.max(0, Math.ceil(y * scale)); j < Math.min(height, (y + h) * scale); j++) {
      for (let i = Math.max(0, Math.ceil(x * scale)); i < Math.min(width, (x + w) * scale); i++) count += pixels[j * width + i];
    }
    return count / Math.max(1, w * h * scale ** 2);
  };
  const inset = (box: Box, by: number): Box => ({
    x: box.x + by, y: box.y + by, width: box.width - 2 * by, height: box.height - 2 * by,
  });
  const empty = (box: Box) => !geometry.text.some(text => overlaps(text, box)) && ink(box) < .012;
  const spots: FormSpot[] = [];
  function add(spot: FormSpot) {
    if (!spots.some(other => {
      const a = other.box, b = spot.box;
      return Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3 &&
        Math.abs(a.width - b.width) < 5 && Math.abs(a.height - b.height) < 4;
    })) spots.push(spot);
  }

  for (const spot of geometry.toggles) {
    const box = spot.box;
    const center = inset(box, Math.min(box.width, box.height) * .23);
    if (empty(center) && ink(inset(box, -1)) > .04) add(spot);
  }
  const horizontal = uniqueEdges(geometry.horizontal);
  const vertical = uniqueEdges(geometry.vertical);
  const used = new Set<Edge>();
  for (const [i, top] of horizontal.entries()) {
    for (let j = i + 1; j < horizontal.length; j++) {
      const bottom = horizontal[j];
      const h = bottom.fixed - top.fixed;
      if (h > 56) break;
      if (h < 9) continue;
      const left = Math.max(top.start, bottom.start) - 1.8;
      const right = Math.min(top.end, bottom.end) + 1.8;
      if (right - left < 25) continue;
      const sides = vertical.filter(edge => edge.fixed >= left && edge.fixed <= right &&
        edge.start <= top.fixed + 1.8 && edge.end >= bottom.fixed - 1.8);
      for (let k = 1; k < sides.length; k++) {
        const box = { x: sides[k - 1].fixed, y: top.fixed, width: sides[k].fixed - sides[k - 1].fixed, height: h };
        if (box.width < 24 || box.width > width / scale * .91) continue;
        used.add(top); used.add(bottom);
        if (empty(inset(box, 2.2))) add({ kind: 'box', box });
      }
    }
  }
  for (const edge of [...horizontal, ...uniqueEdges(geometry.underscores)]) {
    const w = edge.end - edge.start;
    if (used.has(edge) || w < 34 || w > width / scale * .81 ||
      spots.some(({ box }) => box.height > 8 && edge.fixed >= box.y - 2 && edge.fixed <= box.y + box.height + 2 &&
        edge.start >= box.x - 3 && edge.end <= box.x + box.width + 3)) continue;
    const above = { x: edge.start + 2, y: edge.fixed - 12, width: w - 4, height: 10 };
    const label = { x: edge.start - 45, y: edge.fixed - 12, width: 43, height: 14 };
    if (empty(above) && (geometry.text.some(text => overlaps(text, label)) || ink(label) > .028 || !horizontal.includes(edge))) {
      add({ kind: 'line', box: { x: edge.start, y: edge.fixed, width: w, height: 0 } });
    }
  }
  // A lone decorative outline or rule is ambiguous. Keep free typing available.
  if (spots.length < 2 || spots.length > 150) return [];
  return spots.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
}
