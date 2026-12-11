import { PSM, type Bbox } from 'tesseract.js';
import { isEngineLoadError } from '../../core/engine-loader.mjs';
import { defaultConvertOptions } from '../../tools/image/formats';
import type { Bounds } from '../../tools/image/geometry';
import type { ImageOcrResult } from '../../tools/image/ocr-options';
import { loadOcrPacks } from '../pdf/ocr-assets';
import { createOcrEngine, type OcrEngine } from '../pdf/ocr-engine';
import { encodeImage } from './codecs';
import { prepareOcrPixels } from './ocr-pixels';
import { renderEditedFrame } from './pipeline';
import type { ImageOcrOutcome, ImageOcrRequest, OcrProgress } from './types';

async function readText(engine: OcrEngine, { frame, bounds: area }: ReturnType<typeof prepareOcrPixels>): Promise<ImageOcrResult> {
  const image = await encodeImage(frame, defaultConvertOptions);
  // OSD turns the text upright internally. Boxes stay in the input frame's coordinates.
  let { data } = await engine.recognize(image, { rotateAuto: true }, { blocks: true, text: false });
  if (!data.blocks?.some(block => block.paragraphs.some(paragraph => paragraph.lines.length))) {
    // Automatic page segmentation can miss isolated labels or a single heading.
    await engine.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT_OSD });
    try {
      ({ data } = await engine.recognize(image, {}, { blocks: true, text: false }));
    } finally {
      await engine.setParameters({ tessedit_pageseg_mode: PSM.AUTO_OSD });
    }
  }
  const angle = -(data.rotateRadians ?? 0);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const { width, height } = frame;
  const map = ({ x0, y0, x1, y1 }: Bbox): Bounds => {
    // Undo Leptonica's smaller deskew rotation to align with the preview.
    const corners = [[x0, y0], [x0, y1], [x1, y0], [x1, y1]].map(([x, y]) => {
      const across = ((x - width / 2) * cos - (y - height / 2) * sin) / width + .5;
      const down = ((x - width / 2) * sin + (y - height / 2) * cos) / height + .5;
      return [
        area.left + Math.min(1, Math.max(0, across)) * (area.right - area.left),
        area.top + Math.min(1, Math.max(0, down)) * (area.bottom - area.top),
      ];
    });
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  };
  return {
    confidence: data.confidence,
    paragraphs: (data.blocks ?? []).flatMap(block => block.paragraphs.map(paragraph =>
      paragraph.lines.flatMap(({ text, bbox }) => text.trim() ? [{ text: text.trim(), bounds: map(bbox) }] : [])
    )).filter(paragraph => paragraph.length),
  };
}

export async function recognizeImages({ files, languages, mobile }: ImageOcrRequest, report: (update: OcrProgress) => void) {
  const packs = await loadOcrPacks(languages, mobile ? 'fast' : 'accurate', report);
  let index = 0;
  let last = -Infinity;
  const update = (message: string, step: number, fraction: number) =>
    report({ message, step, totalSteps: 4, fraction, file: { index: index + 1, total: files.length } });
  update('Starting text recognition', 1, 0);
  const engine = await createOcrEngine(packs, progress => {
    if (progress.status !== 'recognizing text' || performance.now() - last < 100) return;
    last = performance.now();
    update('Recognizing text', 4, .45 + .55 * progress.progress);
  });
  try {
    await engine.setParameters({ tessedit_pageseg_mode: PSM.AUTO_OSD });
    const outcomes: ImageOcrOutcome[] = [];
    for (const file of files) {
      last = -Infinity;
      try {
        update('Preparing image', 2, .1);
        const frame = await renderEditedFrame(file, (stage, detail, tiles, download) => {
          if (download || tiles) report({ message: detail ?? stage, step: 2, totalSteps: 4, download, tiles });
        });
        const prepared = prepareOcrPixels(frame, 1, file.area, mobile);
        update('Checking orientation and recognizing text', 3, .3);
        const result = await readText(engine, prepared);
        outcomes.push({ id: file.id, result });
      } catch (error) {
        if (isEngineLoadError(error)) throw error;
        outcomes.push({ id: file.id, error: 'Could not read text from this image. Try a smaller image or select the text area.' });
      }
      index++;
    }
    return outcomes;
  } finally {
    await engine.terminate();
  }
}
