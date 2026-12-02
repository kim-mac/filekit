import { PDFArray, PDFBool, PDFHexString, PDFName, PDFStream, PDFString, TextRenderingMode,
  beginText, endText, popGraphicsState, pushGraphicsState, setFontAndSize, setTextMatrix,
  setTextRenderingMode, showText, type PDFDocument, type PDFOperator } from 'pdf-lib';
import type { Matrix } from '../../tools/pdf/overlay';

interface OcrWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

interface OcrLine {
  baseline?: OcrWord['bbox'];
  words: OcrWord[];
}

export interface PlacedOcrWord { text: string; matrix: Matrix }

export function hasExtractableText(items: readonly unknown[]) {
  return items.some(item => typeof item === 'object' && item !== null && 'str' in item &&
    typeof item.str === 'string' && /[\p{L}\p{N}\p{S}\p{P}]/u.test(item.str.replaceAll('\uFFFD', '')));
}

export function placeOcrLine({ baseline, words }: OcrLine, toPdf: (x: number, y: number) => number[],
  rightToLeft = false): PlacedOcrWord[] {
  const length = baseline ? Math.hypot(baseline.x1 - baseline.x0, baseline.y1 - baseline.y0) : 0;
  const u = baseline && length ? (baseline.x1 - baseline.x0) / length : 1;
  const v = baseline && length ? (baseline.y1 - baseline.y0) / length : 0;
  const lineBottom = baseline ? -v * baseline.x0 + u * baseline.y0 : undefined;
  return words.flatMap(({ text, bbox: { x0, y0, x1, y1 } }) => {
    if (!text.trim() || x1 <= x0 || y1 <= y0) return [];
    // Project the word box onto the baseline and its perpendicular, including vertical scan text.
    const corners = [[x0, y0], [x0, y1], [x1, y0], [x1, y1]];
    const along = corners.map(([x, y]) => u * x + v * y);
    const across = corners.map(([x, y]) => -v * x + u * y);
    const start = Math.min(...along);
    const end = Math.max(...along);
    const top = Math.min(...across);
    const bottom = Math.max(...across);
    const base = lineBottom !== undefined && lineBottom >= top && lineBottom <= bottom ? lineBottom : bottom;
    const height = bottom - top;
    const [x, y] = toPdf(u * start - v * base, v * start + u * base);
    const [rightX, rightY] = toPdf(u * end - v * base, v * end + u * base);
    const [topX, topY] = toPdf(u * start - v * (base - height), v * start + u * (base - height));
    // PDF text uses visual glyph order. Reverse RTL graphemes while retaining combining marks.
    const visual = rightToLeft && /\p{Script=Arabic}/u.test(text)
      ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), item => item.segment).reverse().join('')
      : text;
    const count = Array.from(visual).length;
    return [{ text: visual, matrix: [(rightX - x) / count, (rightY - y) / count, topX - x, topY - y, x, y] }];
  });
}

const hex = (value: number) => value.toString(16).padStart(4, '0');
const ocrLayer = PDFName.of('FileKitOCRLayer');

export function addOcrText(pdf: PDFDocument, layers: ReadonlyMap<number, PlacedOcrWord[]>) {
  const glyphs = new Map<string, number>();
  for (const words of layers.values()) {
    for (const { text } of words) {
      for (const char of text) if (!glyphs.has(char)) glyphs.set(char, glyphs.size + 1);
    }
  }
  if (!glyphs.size) return;
  if (glyphs.size >= 65_536) throw new Error('OCR produced too many distinct characters. Try fewer pages.');
  const mappings = Array.from(glyphs, ([char, id]) => {
    const unicode = Array.from({ length: char.length }, (_, index) => hex(char.charCodeAt(index))).join('');
    return `<${hex(id)}> <${unicode}>`;
  });
  const chunks = [];
  for (let offset = 0; offset < mappings.length; offset += 100) {
    const chunk = mappings.slice(offset, offset + 100);
    chunks.push(`${chunk.length} beginbfchar\n${chunk.join('\n')}\nendbfchar`);
  }
  const { context } = pdf;
  const toUnicode = context.register(context.flateStream(`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /FileKitOCR def
/CMapType 2 def
1 begincodespacerange
<0000> <ffff>
endcodespacerange
${chunks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`));
  const descriptor = context.register(context.obj({
    Type: 'FontDescriptor', FontName: 'FileKitOCR', Flags: 4, FontBBox: [0, -200, 1000, 800],
    Ascent: 800, Descent: -200, CapHeight: 800, ItalicAngle: 0, StemV: 80,
  }));
  // The font supplies Unicode and metrics for selection. Mode 3 never paints a glyph.
  const descendant = context.register(context.obj({
    Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'FileKitOCR', FontDescriptor: descriptor,
    CIDSystemInfo: { Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 },
    DW: 1000, CIDToGIDMap: 'Identity',
  }));
  const font = context.register(context.obj({
    Type: 'Font', Subtype: 'Type0', BaseFont: 'FileKitOCR', Encoding: 'Identity-H',
    DescendantFonts: [descendant], ToUnicode: toUnicode,
  }));
  for (const [index, words] of layers) {
    if (!words.length) continue;
    const page = pdf.getPage(index);
    const resource = page.node.newFontDictionary('OCR', font);
    const contents = page.node.Contents();
    if (contents instanceof PDFArray) {
      for (let i = contents.size() - 1; i >= 0; i--) {
        const stream = context.lookup(contents.get(i));
        if (stream instanceof PDFStream && stream.dict.lookup(ocrLayer) === PDFBool.True) contents.remove(i);
      }
    }
    const operators: PDFOperator[] = [pushGraphicsState(), beginText(), setTextRenderingMode(TextRenderingMode.Invisible), setFontAndSize(resource, 1)];
    for (const { text, matrix } of words) {
      const codes = Array.from(text, char => hex(glyphs.get(char)!)).join('');
      operators.push(setTextMatrix(...matrix), showText(PDFHexString.of(codes)));
    }
    operators.push(endText(), popGraphicsState());
    const stream = context.contentStream(operators);
    stream.dict.set(ocrLayer, PDFBool.True);
    page.node.addContentStream(context.register(stream));
  }
}
