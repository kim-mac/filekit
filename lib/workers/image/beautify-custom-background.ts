import { beautifyImageLayout, type BeautifyImagePreview, type BeautifyOptions } from '../../tools/image/beautify-options';
import { defaultBlur } from '../../tools/image/blur-options';
import { applyRegionBlur } from './blur';
import { resizePreview } from './pixels';

function sampleAxis(length: number, offset: number, extent: number, sourceLength: number, repeat: boolean) {
  const first = new Int32Array(length);
  const next = new Int32Array(length);
  const mix = new Float32Array(length);
  const index = (pixel: number) => repeat
    ? ((pixel % sourceLength) + sourceLength) % sourceLength
    : Math.max(0, Math.min(sourceLength - 1, pixel));
  for (let pixel = 0; pixel < length; pixel++) {
    const local = (pixel + .5 - offset) / extent;
    if (!repeat && (local < 0 || local >= 1)) {
      first[pixel] = -1;
      continue;
    }
    const position = local * sourceLength - .5;
    const start = Math.floor(position);
    first[pixel] = index(start);
    next[pixel] = index(start + 1);
    mix[pixel] = position - start;
  }
  return { first, next, mix };
}

type ImageEffects = Pick<BeautifyOptions, 'imageMode' | 'imagePosition' | 'imageOverlay' | 'imageBlur'>;

export function paintCustomBackground(output: ImageData, image: BeautifyImagePreview, options: ImageEffects, scale: number) {
  let { frame } = image;
  if (options.imageBlur) {
    // The Gaussian only needs a smaller texture once its radius is several pixels wide.
    const texture = resizePreview(frame, Math.ceil(8000 / options.imageBlur));
    frame = texture === frame ? new ImageData(frame.data.slice(), frame.width, frame.height) : texture;
    applyRegionBlur(frame, { ...defaultBlur, inverted: true, strength: options.imageBlur }, frame);
  }

  const rect = beautifyImageLayout(output, image.size, options.imageMode, options.imagePosition, scale);
  const columns = sampleAxis(output.width, rect.x, rect.width, frame.width, rect.repeat);
  const rows = sampleAxis(output.height, rect.y, rect.height, frame.height, rect.repeat);
  const opacity = Math.abs(options.imageOverlay) / 100;
  const tint = options.imageOverlay > 0 ? 255 * opacity : 0;
  const { data } = frame;
  for (let y = 0; y < output.height; y++) {
    if (rows.first[y] < 0) continue;
    const top = rows.first[y] * frame.width;
    const bottom = rows.next[y] * frame.width;
    const dy = rows.mix[y];
    for (let x = 0; x < output.width; x++) {
      const left = columns.first[x];
      if (left < 0) continue;
      const right = columns.next[x];
      const dx = columns.mix[x];
      const a = (top + left) * 4;
      const b = (top + right) * 4;
      const c = (bottom + left) * 4;
      const d = (bottom + right) * 4;
      const wa = (1 - dx) * (1 - dy) * data[a + 3];
      const wb = dx * (1 - dy) * data[b + 3];
      const wc = (1 - dx) * dy * data[c + 3];
      const wd = dx * dy * data[d + 3];
      const alpha = wa + wb + wc + wd;
      if (!alpha) continue;
      const target = (y * output.width + x) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const color = (data[a + channel] * wa + data[b + channel] * wb + data[c + channel] * wc + data[d + channel] * wd) / alpha;
        output.data[target + channel] = color * (1 - opacity) + tint;
      }
      output.data[target + 3] = alpha;
    }
  }
}
