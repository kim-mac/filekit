import { expose, releaseProxy, transfer, type Remote } from 'comlink';
import {
  compressImage, compressionReference, exportImage, exportZip, renderBeautifyDraft, renderComparison, renderDraft, renderPreview,
  retainPreview, releaseFullPreview, zipCompressed,
} from './image/pipeline';
import type { ImageWorkerApi, ProgressCallback } from './image/types';

function withProgress<Request, Result>(run: (request: Request, progress: ProgressCallback) => Promise<Result>) {
  return async (request: Request, progress: ProgressCallback) => {
    try {
      return await run(request, progress);
    } finally {
      (progress as unknown as Remote<ProgressCallback>)[releaseProxy]();
    }
  };
}

const api: ImageWorkerApi = {
  retainPreview,
  releaseFullPreview,
  async renderDraft(request) {
    const frame = await renderDraft(request);
    return frame && transfer(frame, [frame.data.buffer]);
  },
  renderBeautifyDraft,
  renderPreview: withProgress(renderPreview),
  renderComparison,
  exportImage: withProgress(exportImage),
  exportZip: withProgress(exportZip),
  compressImage: withProgress(compressImage),
  compressionReference: withProgress(compressionReference),
  zipCompressed: withProgress(zipCompressed),
};
expose(api);
