import { beautifyLayout, type BeautifyOptions, type BeautifyRect } from '../../tools/image/beautify-options';
import type { Size } from '../../tools/image/geometry';
import { paintBeautifyBackground, rgb } from './beautify-background';
import { paintCustomBackground } from './beautify-custom-background';
import { resizeRaster } from './pixels';

function blend(data: Uint8ClampedArray, i: number, red: number, green: number, blue: number, alpha: number) {
  if (alpha <= 0) return;
  if (alpha >= 1 || data[i + 3] === 0) {
    data[i] = red;
    data[i + 1] = green;
    data[i + 2] = blue;
    data[i + 3] = alpha * 255;
    return;
  }
  const remaining = data[i + 3] / 255 * (1 - alpha);
  const total = alpha + remaining;
  data[i] = (red * alpha + data[i] * remaining) / total;
  data[i + 1] = (green * alpha + data[i + 1] * remaining) / total;
  data[i + 2] = (blue * alpha + data[i + 2] * remaining) / total;
  data[i + 3] = total * 255;
}

const unit = (value: number) => Math.max(0, Math.min(1, value));

function roundedDistance(x: number, y: number, halfWidth: number, halfHeight: number, radius: number) {
  const dx = Math.abs(x) - Math.max(0, halfWidth - radius);
  const dy = Math.abs(y) - Math.max(0, halfHeight - radius);
  return (dx > 0 && dy > 0 ? Math.sqrt(dx * dx + dy * dy) : Math.max(dx, dy)) - radius;
}

const shadows = { soft: [10, 5, .58], medium: [19, 10, .76], strong: [30, 17, 1] } as const;

function paintShadow(frame: ImageData, rect: BeautifyRect, radius: number, scale: number, options: BeautifyOptions) {
  if (options.shadow === 'none' || !options.opacity) return;
  const [blur, offset, intensity] = shadows[options.shadow];
  const spread = blur * scale * 3;
  const drop = offset * scale;
  const opacity = options.opacity / 100 * intensity;
  const left = Math.max(0, Math.floor(rect.x - spread));
  const right = Math.min(frame.width, Math.ceil(rect.x + rect.width + spread));
  const top = Math.max(0, Math.floor(rect.y + drop - spread));
  const bottom = Math.min(frame.height, Math.ceil(rect.y + rect.height + drop + spread));
  const halfW = rect.width / 2;
  const halfH = rect.height / 2;
  for (let y = top; y < bottom; y++) {
    const dy = y + .5 - rect.y - halfH - drop;
    let i = (y * frame.width + left) * 4;
    for (let x = left; x < right; x++, i += 4) {
      const distance = roundedDistance(x + .5 - rect.x - halfW, dy, halfW, halfH, radius);
      const weight = unit(.5 - distance / spread);
      blend(frame.data, i, 8, 10, 21, opacity * weight * weight * (3 - 2 * weight));
    }
  }
}

function paintWindow(output: ImageData, source: ImageData, layout: ReturnType<typeof beautifyLayout>, options: BeautifyOptions) {
  const { window: rect, image, radius, bar, scale } = layout;
  const left = Math.max(0, Math.floor(rect.x));
  const right = Math.min(output.width, Math.ceil(rect.x + rect.width));
  const top = Math.max(0, Math.floor(rect.y));
  const bottom = Math.min(output.height, Math.ceil(rect.y + rect.height));
  const scaled = resizeRaster(source, {
    width: Math.max(1, Math.round(image.width)), height: Math.max(1, Math.round(image.height)),
  });
  const halfW = rect.width / 2;
  const halfH = rect.height / 2;
  const border = options.border === 'light' ? 255 : 0;
  const barColor = options.frame === 'dark' ? rgb('#252c3c') : rgb('#f2f4f8');
  const barTint = options.frame === 'dark' ? rgb('#414c63') : rgb('#dce1eb');
  const dots = [rgb('#ff6159'), rgb('#ffbd2e'), rgb('#28c840')];

  for (let y = top; y < bottom; y++) {
    const localY = y + .5 - rect.y;
    const row = Math.min(scaled.height - 1, Math.max(0, Math.floor((localY - bar) * scaled.height / image.height)));
    let i = (y * output.width + left) * 4;
    for (let x = left; x < right; x++, i += 4) {
      const localX = x + .5 - rect.x;
      const distance = roundedDistance(localX - halfW, localY - halfH, halfW, halfH, radius);
      const coverage = unit(.5 - distance);
      if (!coverage) continue;
      if (localY < bar) {
        const addressWidth = rect.width * .46;
        const button = Math.round((localX / scale - 15) / 14);
        const dot = options.frame === 'mac' && button >= 0 && button < 3 &&
          Math.hypot(localX - (15 + button * 14) * scale, localY - bar / 2) < 4.5 * scale;
        const address = options.frame !== 'mac' && roundedDistance(localX - halfW, localY - bar / 2,
          addressWidth / 2, bar * .23, bar * .23) <= 0;
        const [red, green, blue] = dot ? dots[button] : address ? barTint : barColor;
        blend(output.data, i, red, green, blue, coverage);
      } else {
        const col = Math.min(scaled.width - 1, Math.max(0, Math.floor(localX * scaled.width / image.width)));
        const p = (row * scaled.width + col) * 4;
        blend(output.data, i, scaled.data[p], scaled.data[p + 1], scaled.data[p + 2], scaled.data[p + 3] / 255 * coverage);
      }
      if (options.border !== 'none') {
        const line = coverage - unit(.5 - distance - scale);
        blend(output.data, i, border, border, border, line * .5);
      }
    }
  }
}

export async function composeBeautify(source: ImageData, size: Size, options: BeautifyOptions, previewEdge?: number) {
  const layout = beautifyLayout(size, options, options.mobile, previewEdge);
  const output = new ImageData(layout.size.width, layout.size.height);
  if (options.background === 'custom-image' && options.customImage) {
    const { loadBeautifyImage } = await import('./beautify-image-source');
    paintCustomBackground(output, await loadBeautifyImage(options.customImage, previewEdge !== undefined), options, layout.scale);
  } else {
    paintBeautifyBackground(output, source, { ...options, seed: options.abstractSeeds?.[options.abstract] ?? options.seed });
  }
  paintShadow(output, layout.window, layout.radius, layout.scale, options);
  paintWindow(output, source, layout, options);
  if (layout.caption.width >= 2 && layout.caption.height >= 3) {
    const { rasterizeCaption } = await import('./beautify-caption');
    const { pixels, width, height } = await rasterizeCaption(layout.caption, options.text.trim(), options.fontSize * layout.scale, options.textColor);
    const left = Math.floor(layout.caption.x);
    const top = Math.floor(layout.caption.y);
    for (let y = 0; y < height && top + y < output.height; y++) {
      for (let x = 0; x < width && left + x < output.width; x++) {
        const i = (y * width + x) * 4;
        blend(output.data, ((y + top) * output.width + left + x) * 4, pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3] / 255);
      }
    }
  }
  return output;
}
