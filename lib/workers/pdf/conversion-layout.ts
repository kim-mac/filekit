export interface Bounds { left: number; top: number; right: number; bottom: number }

export interface TextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  rtl?: boolean;
}

export interface Span extends Bounds, TextRun {
  size: number;
  baseline: number;
}

export interface ImagePlacement extends Bounds { box: Bounds }

export interface Line extends Bounds {
  kind: 'line';
  runs: TextRun[];
  size: number;
  baseline: number;
  heading?: 1 | 2 | 3;
  list?: { marker: string; start?: number };
}

export interface Table extends Bounds { kind: 'table'; rows: TextRun[][][] }
export interface ImageBlock extends ImagePlacement { kind: 'image'; data?: ArrayBuffer }
export type Block = Line | Table | ImageBlock;

const text = (runs: readonly TextRun[]) => runs.map(run => run.text).join('');
const markerPattern = /^(?:([0-9]{1,4})[.)]|[•◦▪‣●*–-])\s+/u;

export function bodyFontSize(pages: readonly (readonly Span[])[]) {
  const weights = new Map<number, number>();
  let total = 0;
  for (const page of pages) {
    for (const span of page) {
      const size = Math.round(span.size * 2) / 2;
      const weight = span.text.trim().length;
      weights.set(size, (weights.get(size) ?? 0) + weight);
      total += weight;
    }
  }
  let seen = 0;
  for (const [size, weight] of [...weights].sort(([first], [second]) => first - second)) {
    seen += weight;
    if (seen > total / 2) return Math.max(1, size);
  }
  return 12;
}

function union(bounds: readonly Bounds[]): Bounds {
  const initial = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  return bounds.reduce((result, box) => ({
    left: Math.min(result.left, box.left), top: Math.min(result.top, box.top),
    right: Math.max(result.right, box.right), bottom: Math.max(result.bottom, box.bottom),
  }), initial);
}

function runsFor(spans: readonly Span[]) {
  const rtl = spans.filter(span => span.rtl).length > spans.length / 2;
  const ordered = rtl ? spans.toReversed() : spans;
  const runs: TextRun[] = [];
  let previous: Span | undefined;
  for (const span of ordered) {
    const gap = previous ? (rtl ? previous.left - span.right : span.left - previous.right) : 0;
    if (previous && gap > Math.min(previous.size, span.size) * 0.14 &&
      !/\s$/u.test(previous.text) && !/^\s/u.test(span.text)) runs.push({ text: ' ', rtl });
    runs.push({ text: span.text, bold: span.bold, italic: span.italic, rtl: span.rtl });
    previous = span;
  }
  return runs;
}

function headingSizes(rows: readonly Span[][], body: number) {
  const sizes = rows.filter(row => isHeading(row, body)).map(row => Math.max(...row.map(span => span.size)));
  return sizes.sort((a, b) => b - a).filter((size, index, sorted) => index === 0 || sorted[index - 1] - size > 1.5);
}

function isHeading(row: readonly Span[], body: number) {
  const visible = row.filter(span => span.text.trim());
  if (!visible.length) return false;
  const size = Math.min(...visible.map(span => span.size));
  const length = visible.reduce((count, span) => count + span.text.length, 0);
  const strong = visible.every(span => span.bold);
  return length <= 140 && (size >= body * 1.24 || strong && size >= body * 1.13);
}

function lineFor(spans: readonly Span[], body: number, headings: readonly number[]): Line {
  const runs = runsFor(spans);
  const size = Math.max(...spans.map(span => span.size));
  const rank = headings.findIndex(value => size >= value - 1.5);
  const heading = isHeading(spans, body) && rank >= 0 ? Math.min(3, rank + 1) as Line['heading'] : undefined;
  const matched = markerPattern.exec(text(runs).trimStart());
  return {
    kind: 'line', runs, size, baseline: spans[0].baseline, ...union(spans), heading,
    list: matched ? { marker: matched[0].trim(), start: matched[1] ? Number(matched[1]) : undefined } : undefined,
  };
}

export function listContent(line: Line): TextRun[] {
  if (!line.list) return line.runs;
  let remove = markerPattern.exec(text(line.runs).trimStart())![0].length + (text(line.runs).length - text(line.runs).trimStart().length);
  const runs: TextRun[] = [];
  for (const run of line.runs) {
    const remaining = run.text.slice(remove);
    if (remaining) runs.push({ ...run, text: remaining });
    remove = Math.max(0, remove - run.text.length);
  }
  return runs;
}

function lineRows(spans: readonly Span[]) {
  const rows: Span[][] = [];
  for (const span of [...spans].sort((first, second) => first.baseline - second.baseline)) {
    const row = rows.at(-1);
    const reference = row?.[0];
    if (reference && span.baseline - reference.baseline <= Math.max(2, Math.min(span.size, reference.size) * 0.32)) row.push(span);
    else rows.push([span]);
  }
  return rows.map(row => row.sort((a, b) => a.left - b.left));
}

function cellsFor(row: readonly Span[], body: number) {
  const cells: Span[][] = [];
  for (const span of row) {
    const cell = cells.at(-1);
    if (cell && span.left - cell.at(-1)!.right < Math.max(12, body * 1.55)) cell.push(span);
    else cells.push([span]);
  }
  return cells;
}

function tableFor(cells: readonly Span[][][], rules: readonly Bounds[], width: number, body: number): Table | undefined {
  const first = cells[0];
  if (first.length < 2 || cells.length < 2) return;
  const bounds = union(cells.flat(2));
  const ruled = rules.some(rule => rule.left <= bounds.left + 6 && rule.right >= bounds.right - 6 &&
    rule.top >= bounds.top - body && rule.bottom <= bounds.bottom + body * 1.5);
  const compact = cells.length >= 3 && first.every((cell, index) =>
    index === 0 || cell[0].left - first[index - 1][0].left < Math.min(width * 0.3, body * 15));
  if (!ruled && !compact) return;
  return { kind: 'table', rows: cells.map(row => row.map(runsFor)), ...bounds };
}

function clusterRows(rows: readonly Span[][], rules: readonly Bounds[], width: number, body: number) {
  const cells = rows.map(row => cellsFor(row, body));
  const clusters: Array<{ row: Span[] } | { block: Table }> = [];
  for (let start = 0; start < rows.length;) {
    const first = cells[start];
    let end = start + 1;
    if (first.length > 1 && !isHeading(rows[start], body)) {
      while (end < rows.length && cells[end].length === first.length && !isHeading(rows[end], body) &&
        rows[end][0].baseline - rows[end - 1][0].baseline <= body * 3 &&
        cells[end].every((cell, index) => Math.abs(cell[0].left - first[index][0].left) <= body * 0.7)) end++;
    }
    const table = tableFor(cells.slice(start, end), rules, width, body);
    if (table) {
      clusters.push({ block: table });
    } else {
      for (let index = start; index < end; index++) clusters.push({ row: rows[index] });
    }
    start = end;
  }
  return clusters;
}

function detectGutter(rows: readonly Span[][], width: number, body: number) {
  const columns = rows.filter(row => !isHeading(row, body)).map(row => cellsFor(row, body).map(union));
  const step = Math.max(6, width / 45);
  let best = 0;
  let gutter: number | undefined;
  // Require text on both sides over overlapping vertical ranges, including when line heights differ.
  for (let x = width * 0.29; x <= width * 0.71; x += step) {
    const left: Bounds[] = [];
    const right: Bounds[] = [];
    let crossings = 0;
    for (const row of columns) {
      if (row.some(cell => cell.left < x + step && cell.right > x - step)) {
        crossings++;
        continue;
      }
      const first = row[0];
      const last = row.at(-1)!;
      if (first.right < x - step) left.push(first);
      if (last.left > x + step) right.push(last);
    }
    if (Math.min(left.length, right.length) < 2) continue;
    const overlap = Math.min(left.at(-1)!.bottom, right.at(-1)!.bottom) - Math.max(left[0].top, right[0].top);
    if (overlap < body * 1.3) continue;
    const gap = Math.min(...right.map(cell => cell.left)) - Math.max(...left.map(cell => cell.right));
    const score = Math.min(left.length, right.length) - crossings + Math.min(1, gap / width);
    if (score > best) {
      best = score;
      gutter = x;
    }
  }
  return gutter;
}

export function layoutPage(spans: readonly Span[], images: readonly ImagePlacement[], rules: readonly Bounds[], width: number, body: number): Block[] {
  const rows = lineRows(spans);
  const headings = headingSizes(rows, body);
  const clusters = clusterRows(rows, rules, width, body);
  const gutter = detectGutter(clusters.flatMap(cluster => 'row' in cluster ? [cluster.row] : []), width, body);
  const blocks: Block[] = clusters.flatMap<Block>(cluster => {
    if ('block' in cluster) return [cluster.block];
    const { row } = cluster;
    if (gutter === undefined || isHeading(row, body) || row.some(span => span.left < gutter && span.right > gutter)) {
      return [lineFor(row, body, headings)];
    }
    const left = row.filter(span => span.right <= gutter);
    const right = row.filter(span => span.left >= gutter);
    return [left, right].filter(column => column.length).map(column => lineFor(column, body, headings));
  });
  blocks.push(...images.map(image => ({ ...image, kind: 'image' as const })));
  const blockPosition = (block: Block) => block.kind === 'line' ? block.baseline : (block.top + block.bottom) / 2;
  blocks.sort((a, b) => blockPosition(a) - blockPosition(b) || a.left - b.left);
  if (gutter === undefined) return blocks;
  const ordered: Block[] = [];
  const left: Block[] = [];
  const right: Block[] = [];
  for (const block of blocks) {
    if (block.right <= gutter && !(block.kind === 'line' && block.heading)) left.push(block);
    else if (block.left >= gutter && !(block.kind === 'line' && block.heading)) right.push(block);
    else {
      ordered.push(...left.splice(0), ...right.splice(0), block);
    }
  }
  return [...ordered, ...left, ...right];
}

export function toPlainText(blocks: readonly Block[]) {
  return blocks.flatMap(block => block.kind === 'line' ? [text(block.runs).trim()] : block.kind === 'table'
    ? block.rows.map(row => row.map(cell => text(cell).trim()).join('\t')) : []).join('\n');
}

const escapeMarkdown = (value: string) => value.replace(/[\\`*_{}\[\]|<>]/g, '\\$&');
const cellText = (cell: TextRun[]) => escapeMarkdown(text(cell).trim());

export function toMarkdown(blocks: readonly Block[]) {
  const lines: string[] = [];
  let previous: Block | undefined;
  for (const block of blocks) {
    if (block.kind === 'image') continue;
    if (block.kind === 'table') {
      if (lines.at(-1)) lines.push('');
      const [header, ...rows] = block.rows;
      for (const row of [header.map(cellText), header.map(() => '---'), ...rows.map(row => row.map(cellText))]) {
        lines.push(`| ${row.join(' | ')} |`);
      }
      lines.push('');
    } else {
      const list = block.list;
      const continuesList = list && previous?.kind === 'line' && previous.list &&
        (previous.list.start === undefined) === (list.start === undefined);
      if (lines.at(-1) && (block.heading || list && !continuesList || !list && previous?.kind === 'line' && previous.list)) lines.push('');
      const prefix = block.heading ? `${'#'.repeat(block.heading)} ` : list ? list.start === undefined ? '- ' : `${list.start}. ` : '';
      const content = escapeMarkdown(text(list ? listContent(block) : block.runs).trim());
      lines.push(prefix + (prefix ? content : content.replace(/^(#{1,6}|[+!-])(?=\s)/, '\\$&')));
      if (block.heading) lines.push('');
    }
    previous = block;
  }
  return lines.join('\n').trimEnd();
}
