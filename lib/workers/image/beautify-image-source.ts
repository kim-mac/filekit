import type { BeautifyImage, BeautifyImagePreview } from '../../tools/image/beautify-options';
import { decodeImage } from './codecs';
import { resizePreview } from './pixels';

async function decode({ blob }: BeautifyImage) {
  const { frame } = await decodeImage(blob);
  return { frame, size: { width: frame.width, height: frame.height } };
}

let cached: { id: string; result: Promise<BeautifyImagePreview> } | undefined;

export function loadBeautifyImage(image: BeautifyImage, preview: boolean) {
  if (!preview) return decode(image);
  if (cached?.id === image.id) return cached.result;
  const result = decode(image).then(({ frame, size }) => ({ frame: resizePreview(frame, 960), size })).catch(error => {
    if (cached?.result === result) cached = undefined;
    throw error;
  });
  cached = { id: image.id, result };
  return result;
}

export async function prepareBeautifyImage(image: BeautifyImage): Promise<BeautifyImagePreview> {
  const { frame, size } = await loadBeautifyImage(image, true);
  return { frame: resizePreview(frame, 160), size };
}
