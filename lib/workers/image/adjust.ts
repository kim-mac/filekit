import { hasAdjustments, type AdjustOptions } from '../../tools/image/adjust-options';

const mix = (original: number, adjusted: number, amount: number) => original + (adjusted - original) * amount;
const clamp = (value: number) => Math.min(255, Math.max(0, value));
const luma = (r: number, g: number, b: number) => .2126 * r + .7152 * g + .0722 * b;

function grainAt(x: number, y: number) {
  const left = Math.floor(x), top = Math.floor(y);
  const fx = x - left, fy = y - top;
  const noise = (column: number, row: number) => {
    // A fixed seed and image-relative coordinates keep the pattern stable across renders.
    let hash = Math.imul(column, 0x8da6b343) ^ Math.imul(row, 0xd8163841) ^ 0x61c88647;
    hash = Math.imul(hash ^ hash >>> 16, 0x45d9f3b);
    return ((hash ^ hash >>> 16) >>> 0) / 0x100000000 * 2 - 1;
  };
  return mix(mix(noise(left, top), noise(left + 1, top), fx),
    mix(noise(left, top + 1), noise(left + 1, top + 1), fx), fy);
}

/** Processes equally sized rasters. Omit target to adjust the supplied frame in place. */
export function adjustRaster(source: ImageData, options: AdjustOptions, target = source): ImageData {
  const { width, height } = source;
  const output = target.data;
  if (!hasAdjustments(options)) {
    if (target !== source) output.set(source.data);
    return target;
  }
  const sharpen = options.sharpen / 100;
  const data = sharpen && output === source.data ? source.data.slice() : source.data;
  const strength = options.strength / 100;
  const brightness = options.brightness * .64;
  const contrast = 1 + options.contrast / 100;
  const highlights = options.highlights * .64;
  const shadows = options.shadows * .64;
  const saturation = 1 + options.saturation / 100;
  const warmth = options.warmth * .32;
  const tint = options.tint * .16;
  const vignette = options.vignette * .005;
  const grain = options.grain * .32;
  const radius = Math.max(1, Math.round(Math.max(width, height) / 1000));
  const sharpenChannel = (index: number, channel: number, left: number, right: number, top: number, bottom: number) => {
    const value = data[index + channel];
    // Treat the invisible part of each neighbor as the center color.
    return value + sharpen / 255 * (
      (value - data[index + left + channel]) * data[index + left + 3] +
      (value - data[index + right + channel]) * data[index + right + 3] +
      (value - data[index + top + channel]) * data[index + top + 3] +
      (value - data[index + bottom + channel]) * data[index + bottom + 3]);
  };

  for (let y = 0; y < height; y++) {
    const v = (y + .5) / height;
    const dy = (2 * v - 1) ** 2;
    const top = (Math.max(0, y - radius) - y) * width * 4;
    const bottom = (Math.min(height - 1, y + radius) - y) * width * 4;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const red = data[i], green = data[i + 1], blue = data[i + 2], alpha = data[i + 3];
      output[i + 3] = alpha;
      if (!alpha && options.filter !== 'Invert') {
        output[i] = red;
        output[i + 1] = green;
        output[i + 2] = blue;
        continue;
      }
      let r = red, g = green, b = blue;
      if (sharpen) {
        const left = -Math.min(x, radius) * 4;
        const right = Math.min(width - 1 - x, radius) * 4;
        r = sharpenChannel(i, 0, left, right, top, bottom);
        g = sharpenChannel(i, 1, left, right, top, bottom);
        b = sharpenChannel(i, 2, left, right, top, bottom);
      }
      if (options.filter === 'Invert') {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
      }
      const gray = luma(r, g, b);
      const lightness = clamp(gray) / 255;
      const tone = 127.5 * (1 - contrast) + brightness + highlights * lightness ** 2 + shadows * (1 - lightness) ** 2;
      const u = (x + .5) / width;
      const falloff = vignette ? 1 - vignette * Math.min(1, (2 * u - 1) ** 2 + dy) : 1;
      const noise = grain ? grain * grainAt(u * 512, v * 512) : 0;
      const base = (gray * contrast + tone) * falloff + noise;
      const color = saturation * contrast * falloff;
      output[i] = mix(red, clamp(base + (r - gray) * color + (warmth + tint) * falloff), strength);
      output[i + 1] = mix(green, clamp(base + (g - gray) * color - 2 * tint * falloff), strength);
      output[i + 2] = mix(blue, clamp(base + (b - gray) * color + (tint - warmth) * falloff), strength);
    }
  }
  return target;
}
