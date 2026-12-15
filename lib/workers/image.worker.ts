import { defaultConvertOptions } from '../tools/image/formats';
import { encodeImage } from './image/codecs';
import { compose } from './image/composition';
import { expose, releaseProxy, transfer, type Remote } from 'comlink';
import {
  compressImage, compressionReference, exportImage, exportZip, prepareAdjustment, renderBeautifyDraft, renderComparison, renderDraft, renderPreview,
  renderWatermarkDraft, retainPreview, releaseFullPreview, zipCompressed,
} from './image/pipeline';
import type { ImageOcrOutcome, ImageOcrRequest, ImageWorkerApi, OcrProgress } from './image/types';

function withProgress<Request, Result, Update>(run: (request: Request, progress: (update: Update) => void) => Promise<Result>) {
  return async (request: Request, progress: (update: Update) => void) => {
    try {
      return await run(request, progress);
    } finally {
      (progress as unknown as Remote<typeof progress>)[releaseProxy]();
    }
  };
}

const api: ImageWorkerApi = {
  encodeSvgPixels: frame => encodeImage(frame, defaultConvertOptions),
  renderSocial: withProgress(async (request, progress) => (await import('./image/social')).renderSocial(request, progress)),
  compose: withProgress(compose),
  retainPreview,
  releaseFullPreview,
  async renderDraft(request) {
    const frame = await renderDraft(request);
    return frame && transfer(frame, [frame.data.buffer]);
  },
  renderBeautifyDraft,
  async renderWatermarkDraft(request) {
    const draft = await renderWatermarkDraft(request);
    return draft && transfer(draft, [draft.frame.data.buffer]);
  },
  async prepareWatermarkLogo(file) {
    const { prepareWatermarkLogo } = await import('./image/watermark-logo');
    return prepareWatermarkLogo(file);
  },
  async shapeText(style) {
    const { shapeText } = await import('./image/text-shape');
    return shapeText(style);
  },
  async prepareBeautifyImage(image) {
    const { prepareBeautifyImage } = await import('./image/beautify-image-source');
    return prepareBeautifyImage(image);
  },
  renderPreview: withProgress(renderPreview),
  prepareAdjustment: withProgress(prepareAdjustment),
  renderComparison,
  exportImage: withProgress(exportImage),
  exportZip: withProgress(exportZip),
  compressImage: withProgress(compressImage),
  compressionReference: withProgress(compressionReference),
  zipCompressed: withProgress(zipCompressed),
  recognizeImages: withProgress<ImageOcrRequest, ImageOcrOutcome[], OcrProgress>(async (request, progress) => {
    const { recognizeImages } = await import('./image/ocr');
    return recognizeImages(request, progress);
  }),
};
expose(api);
