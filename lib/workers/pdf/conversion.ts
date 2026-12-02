import type { ConversionOptions } from '../../tools/pdf/ocr-convert';
import { bodyFontSize, layoutPage, toMarkdown, toPlainText } from './conversion-layout';
import { captureConversionImage, readConversionPage } from './conversion-page';
import type { WordPage } from './conversion-word';
import type { PdfRenderer } from './render';
import type { PdfRasterRegion } from './pdfium-raster';
import type { ReportPdfProgress } from './types';

export interface ConversionResult { blob?: Blob; missingPages: number[]; limited?: boolean }

export async function convertPdf(blob: Blob, pageCount: number, options: ConversionOptions, mobile: boolean,
  renderer: Pick<PdfRenderer, 'page' | 'discard' | 'raster' | 'canRender' | 'pdfiumPixels'>,
  report: ReportPdfProgress): Promise<ConversionResult> {
  const id = crypto.randomUUID();
  const word = options.format === 'docx';
  const exact = word && options.wordMode === 'exact';
  const mode = exact ? options.exactText ? 'image-text' : 'image' : word ? 'word' : options.format === 'md' ? 'markdown' : 'text';
  const totalSteps = pageCount * (word ? 2 : 1) + 1;
  const pages: Awaited<ReturnType<typeof readConversionPage>>[] = [];
  const missingPages: number[] = [];
  try {
    for (let index = 0; index < pageCount; index++) {
      report({ message: `Page ${index + 1} of ${pageCount} — reading layout`, step: index + 1, totalSteps });
      const page = await renderer.page(id, blob, index, mobile, mode === 'word' || mode === 'markdown');
      try {
        const extracted = await readConversionPage(page, mode);
        if (extracted.missing) missingPages.push(index + 1);
        pages.push(extracted);
      } finally {
        page.cleanup();
      }
    }
    if (missingPages.length && !options.allowMissing) return { missingPages };
    const body = bodyFontSize(pages.map(page => page.spans));
    const blocks = pages.map(page => layoutPage(page.spans, page.images, page.rules, page.layoutWidth, body));
    if (!word) {
      report({ message: 'Writing document', step: totalSteps, totalSteps });
      const markdown = options.format === 'md';
      const pageSeparator = !options.pageBreaks ? '\n\n' : markdown ? '\n\n---\n\n' : '\n\f\n';
      const content = blocks.map(markdown ? toMarkdown : toPlainText).join(pageSeparator);
      return { blob: new Blob([content], { type: markdown ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8' }), missingPages };
    }
    let limited = false;
    const wordPages: WordPage[] = [];
    for (const [index, info] of pages.entries()) {
      const pageBlocks = blocks[index];
      report({ message: `Page ${index + 1} of ${pageCount} — ${exact ? 'rendering page image' : 'formatting content'}`,
        step: pageCount + index + 1, totalSteps });
      let image: ArrayBuffer | undefined;
      if (exact) {
        const result = await renderer.raster({ kind: 'pdf', source: id, id: `${id}:${index}`, index, rotation: 0 }, blob,
          { format: 'png', dpi: mobile ? 150 : 300, mobile, fitToLimit: true });
        image = await result.blob.arrayBuffer();
        limited ||= result.limited || Math.max(info.width, info.height) > 22 * 72;
      } else if (pageBlocks.some(block => block.kind === 'image')) {
        const page = await renderer.page(id, blob, index, mobile);
        const fallback = renderer.canRender ? undefined : (region: PdfRasterRegion) =>
          renderer.pdfiumPixels(id, blob, index, region);
        try {
          for (const block of pageBlocks) {
            if (block.kind !== 'image') continue;
            const result = await captureConversionImage(page, block.box, mobile, fallback);
            block.data = result.data;
            limited ||= result.limited;
          }
        } finally {
          page.cleanup();
        }
      }
      wordPages.push({ blocks: pageBlocks, width: info.width, height: info.height, image });
    }
    report({ message: 'Writing Word document', step: totalSteps, totalSteps });
    const { writeConversionWord } = await import('./conversion-word');
    return { blob: await writeConversionWord(wordPages, exact), missingPages, limited };
  } finally {
    await renderer.discard(id);
  }
}
