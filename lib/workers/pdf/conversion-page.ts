import { OPS, Util, type PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextItem } from 'pdfjs-dist/types/src/display/api.js';
import { encodeImage } from '../image/codecs';
import type { Bounds, ImagePlacement, Span } from './conversion-layout';
import { hasExtractableText } from './ocr-text';
import type { PdfRasterRegion } from './pdfium-raster';

type Matrix = number[];
type OperatorList = Awaited<ReturnType<PDFPageProxy['getOperatorList']>>;
const identity = [1, 0, 0, 1, 0, 0];

function transformBounds(box: Bounds, matrix: Matrix): Bounds {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  Util.axialAlignedBoundingBox([box.left, box.top, box.right, box.bottom], matrix, bounds);
  return { left: bounds[0], top: bounds[1], right: bounds[2], bottom: bounds[3] };
}

function textOrientation(items: readonly TextItem[], viewport: Matrix): Matrix {
  // Use the predominant baseline so deskew and quarter turns retain OCR reading order.
  const scores = Array.from({ length: 4 }, () => ({ weight: 0, offset: 0 }));
  for (const item of items) {
    const [a, b] = Util.transform(viewport, item.transform);
    const angle = Math.atan2(b, a);
    if (!Number.isFinite(angle)) continue;
    const quarter = Math.round(angle / (Math.PI / 2));
    const offset = angle - quarter * Math.PI / 2;
    const score = scores[(quarter + 4) % 4];
    const weight = item.str.trim().length;
    score.weight += weight;
    score.offset += offset * weight;
  }
  const best = scores.reduce((winner, score) => score.weight > winner.weight ? score : winner);
  const angle = scores.indexOf(best) * Math.PI / 2 + (best.weight > 0 ? best.offset / best.weight : 0);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [cos, -sin, sin, cos, 0, 0];
}

interface FontFlags { bold: boolean; italic: boolean }

async function fontFlags(page: PDFPageProxy, operators: OperatorList, textItems: readonly TextItem[]) {
  const names = new Set(textItems.map(item => item.fontName));
  const needed = new Set<string>();
  for (let index = 0; index < operators.fnArray.length; index++) {
    if (operators.fnArray[index] !== OPS.setFont) continue;
    const [name] = operators.argsArray[index];
    if (names.has(name)) needed.add(name);
  }
  const flags = new Map<string, FontFlags>();
  await Promise.all([...needed].map(name => new Promise<void>(resolve => {
    page.commonObjs.get(name, (font: {
      name?: string; bold?: boolean; black?: boolean; italic?: boolean; cssFontInfo?: { fontWeight?: string; italicAngle?: string };
    }) => {
      flags.set(name, {
        bold: Boolean(font?.bold || font?.black || /bold|black|heavy|demi/i.test(font?.name ?? '') ||
          Number(font?.cssFontInfo?.fontWeight) >= 600),
        italic: Boolean(font?.italic || /italic|oblique/i.test(font?.name ?? '') ||
          Math.abs(Number(font?.cssFontInfo?.italicAngle)) > 0),
      });
      resolve();
    }, () => resolve());
  })));
  return flags;
}

interface PageGeometry { images: ImagePlacement[]; rules: Bounds[] }

function pageGeometry(operators: OperatorList, viewport: Matrix, layout: Matrix,
  width: number, height: number, includeImages: boolean): PageGeometry {
  const images: ImagePlacement[] = [];
  const rules: Bounds[] = [];
  const stack: Matrix[] = [];
  let current = identity;
  const addImage = (matrix: Matrix) => {
    if (!includeImages) return;
    const box = transformBounds({ left: 0, right: 1, top: 0, bottom: 1 }, Util.transform(viewport, matrix));
    box.left = Math.max(0, box.left);
    box.right = Math.min(width, box.right);
    box.top = Math.max(0, box.top);
    box.bottom = Math.min(height, box.bottom);
    if (box.right - box.left < 2 || box.bottom - box.top < 2) return;
    const previous = images.find(image => Math.abs(image.box.left - box.left) < 1 && Math.abs(image.box.right - box.right) < 1 &&
      Math.abs(image.box.top - box.top) < 1 && Math.abs(image.box.bottom - box.bottom) < 1);
    if (!previous) images.push({ ...transformBounds(box, layout), box });
  };
  for (let index = 0; index < operators.fnArray.length; index++) {
    const args = operators.argsArray[index];
    switch (operators.fnArray[index]) {
      case OPS.save:
        stack.push(current);
        break;
      case OPS.paintFormXObjectBegin:
        stack.push(current);
        if (args[0]) current = Util.transform(current, args[0]);
        break;
      case OPS.restore:
      case OPS.paintFormXObjectEnd:
        current = stack.pop() ?? identity;
        break;
      case OPS.transform:
        current = Util.transform(current, args);
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
        addImage(current);
        break;
      case OPS.paintImageXObjectRepeat: {
        if (!includeImages) break;
        const [, x, y, positions] = args;
        for (let offset = 0; offset < positions.length; offset += 2) {
          addImage(Util.transform(current, [x, 0, 0, y, positions[offset], positions[offset + 1]]));
        }
        break;
      }
      case OPS.paintInlineImageXObjectGroup:
        if (includeImages) {
          for (const placement of args[1]) addImage(Util.transform(current, placement.transform));
        }
        break;
      case OPS.constructPath: {
        const [verb, , points] = args;
        if (!points || verb === OPS.endPath) break;
        const [left, top, right, bottom] = points;
        const rule = transformBounds({ left, top, right, bottom }, Util.transform(layout, Util.transform(viewport, current)));
        if (rule.right - rule.left > 18 && rule.bottom - rule.top <= 2.5) rules.push(rule);
        break;
      }
    }
  }
  return { images, rules };
}

export async function readConversionPage(page: PDFPageProxy, mode: 'text' | 'markdown' | 'word' | 'image' | 'image-text') {
  const viewport = page.getViewport({ scale: 1 });
  let layoutWidth = viewport.width;
  const empty = { spans: [], images: [], rules: [], layoutWidth, width: viewport.width, height: viewport.height };
  if (mode === 'image') return { ...empty, missing: false };
  const { items } = await page.getTextContent();
  const textItems = items.filter(item => 'str' in item && item.str.trim().length > 0) as TextItem[];
  const missing = !hasExtractableText(textItems);
  if (missing && mode !== 'word') return { ...empty, missing };
  const orientation = textOrientation(textItems, viewport.transform);
  const layoutBox = transformBounds({ left: 0, top: 0, right: viewport.width, bottom: viewport.height }, orientation);
  layoutWidth = layoutBox.right - layoutBox.left;
  orientation[4] -= layoutBox.left;
  orientation[5] -= layoutBox.top;
  const matrix = Util.transform(orientation, viewport.transform);
  const scale = Math.hypot(viewport.transform[0], viewport.transform[1]);
  const operators = mode === 'markdown' || mode === 'word' ? await page.getOperatorList() : undefined;
  const fonts = operators && !missing ? await fontFlags(page, operators, textItems) : undefined;
  const spans: Span[] = missing ? [] : textItems.map(item => {
    const [a, b, c, d, x, y] = Util.transform(matrix, item.transform);
    const size = Math.max(1, Math.hypot(c, d));
    const reversed = a < 0 && Math.abs(a) > Math.abs(b);
    const width = item.width * scale;
    const left = reversed ? x - width : x;
    return {
      text: item.str, left, right: reversed ? x : x + width,
      top: y - size, bottom: y + size * .2, baseline: y, size, rtl: item.dir === 'rtl',
      ...fonts?.get(item.fontName),
    };
  }).filter(span => Number.isFinite(span.left) && Number.isFinite(span.baseline) && Number.isFinite(span.right) && Number.isFinite(span.size));
  const geometry = operators ? pageGeometry(operators, viewport.transform, orientation, viewport.width, viewport.height, mode === 'word') : empty;
  const usesInvisibleText = operators?.fnArray.some((operation, index) =>
    operation === OPS.setTextRenderingMode && operators.argsArray[index][0] === 3);
  // A large scan with an invisible text layer is already represented by editable text.
  const images = !usesInvisibleText ? geometry.images : geometry.images.filter(image => {
    const wide = image.right - image.left > layoutWidth * 0.6;
    const tall = image.bottom - image.top > (layoutBox.bottom - layoutBox.top) * 0.6;
    const covered = spans.filter(span => span.left >= image.left && span.right <= image.right &&
      span.baseline >= image.top && span.baseline <= image.bottom).length;
    return !(wide && tall && covered > 0 && covered / spans.length >= .8);
  });
  return { spans, images, rules: geometry.rules, layoutWidth, width: viewport.width, height: viewport.height, missing };
}

export async function captureConversionImage(page: PDFPageProxy, box: Bounds, mobile: boolean,
  fallback?: (region: PdfRasterRegion) => Promise<ImageData>) {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const desiredScale = (mobile ? 150 : 300) / 72;
  const scale = Math.min(desiredScale, 4096 / Math.max(width, height), Math.sqrt(12_000_000 / (width * height)));
  const viewport = page.getViewport({ scale });
  const region = {
    width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)),
    x: Math.round(box.left * scale), y: Math.round(box.top * scale),
    pageWidth: Math.round(viewport.width), pageHeight: Math.round(viewport.height),
  };
  async function result(frame: ImageData) {
    const image = await encodeImage(frame, { format: 'png', quality: 100, background: '#ffffff' });
    return { data: await image.arrayBuffer(), limited: scale < desiredScale };
  }
  if (fallback) return result(await fallback(region));
  const canvas = new OffscreenCanvas(region.width, region.height);
  try {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Could not render embedded images on this device.');
    // Render the displayed area, preserving the PDF's clip, opacity, rotation and masks.
    await page.render({
      canvas: null, canvasContext: context as unknown as CanvasRenderingContext2D,
      viewport, transform: [1, 0, 0, 1, -box.left * scale, -box.top * scale], background: '#ffffff',
    }).promise;
    return await result(context.getImageData(0, 0, canvas.width, canvas.height));
  } finally {
    canvas.width = canvas.height = 0;
  }
}
