import { abstractPalettes, gradientPresets, type BeautifyOptions } from '../../tools/image/beautify-options';
import { resizePreview } from './pixels';

type RGB = readonly [number, number, number];
export const rgb = (hex: string): RGB => {
  const color = Number.parseInt(hex.slice(1), 16);
  return [color >> 16, (color >> 8) & 255, color & 255];
};

export function abstractShapes(seed: number) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  }
  return Array.from({ length: 4 }, () => ({
    x: random(), y: random(), spread: .16 + random() * .36, phase: random() * Math.PI * 2,
  }));
}

function linear(frame: ImageData, colors: readonly RGB[], angle: number) {
  const { width, height, data } = frame;
  const radians = angle * Math.PI / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const range = Math.abs(dx) * width + Math.abs(dy) * height;
  const levels = 4096;
  const lookup = new Uint32Array(levels + 1);
  const bytes = new Uint8ClampedArray(lookup.buffer);
  for (let index = 0; index <= levels; index++) {
    const step = index / levels * (colors.length - 1);
    const start = Math.min(colors.length - 2, Math.floor(step));
    const t = step - start;
    for (let channel = 0; channel < 3; channel++) {
      bytes[index * 4 + channel] = colors[start][channel] * (1 - t) + colors[start + 1][channel] * t;
    }
    bytes[index * 4 + 3] = 255;
  }
  const target = new Uint32Array(data.buffer);
  const stepX = dx / range * levels;
  for (let y = 0; y < height; y++) {
    let position = (.5 + ((.5 - width / 2) * dx + (y + .5 - height / 2) * dy) / range) * levels;
    const row = y * width;
    for (let x = 0; x < width; x++, position += stepX) target[row + x] = lookup[Math.round(position)];
  }
}

const meshPoints = [[.77, .18], [.15, .24], [.88, .85]] as const;

function artwork(colors: readonly RGB[], style: BeautifyOptions['abstract'] | 'mesh', seed: number) {
  const shapes = style === 'mesh' ? meshPoints.map(([x, y]) => ({ x, y, spread: .4, phase: 0 })) : abstractShapes(seed);
  return (x: number, y: number, row: number, column: number): RGB => {
    let [red, green, blue] = colors[0];
    for (const [index, shape] of shapes.entries()) {
      const distance = ((x - shape.x) ** 2 + (y - shape.y) ** 2) / shape.spread ** 2;
      const strength = style === 'waves'
        ? .65 * (.5 + .5 * Math.cos((x + y) * (4 + index * 2) + 1.6 * Math.sin(y * 5) + shape.phase)) ** 3
        : Math.exp(-distance) * (style === 'glow' ? .6 + .38 * Math.exp(-distance * 6) : .85);
      const [r, g, b] = colors[index % (colors.length - 1) + 1];
      red += (r - red) * strength;
      green += (g - green) * strength;
      blue += (b - blue) * strength;
    }
    const noise = style === 'grain'
      ? ((Math.imul(row + seed, 0x1f123bb5) ^ Math.imul(column + 1, 0x159a55e5)) >>> 24) / 255 * 21 - 10.5
      : 0;
    return [red + noise, green + noise, blue + noise];
  };
}

function dominantColors(frame: ImageData): RGB[] {
  const { data } = resizePreview(frame, 64);
  const counts = new Map<number, { count: number; red: number; green: number; blue: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 64) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const color = counts.get(key) ?? { count: 0, red: 0, green: 0, blue: 0 };
    color.count++;
    color.red += r;
    color.green += g;
    color.blue += b;
    counts.set(key, color);
  }
  const sorted = [...counts.values()].sort((a, b) => b.count - a.count).map(({ count, red, green, blue }): RGB =>
    [red / count, green / count, blue / count]);
  const primary = sorted[0] ?? rgb('#2b3b5b');
  const accents = sorted.filter(([red, green, blue]) => Math.hypot(red - primary[0], green - primary[1], blue - primary[2]) > 55).slice(0, 2);
  return [primary, ...accents, [primary[0] * .45, primary[1] * .45, primary[2] * .45]];
}

function blurredImage(frame: ImageData, aspect: number) {
  // Repeated box passes on a small texture make a soft blur without reading
  // the full screenshot for every background pixel.
  const image = resizePreview(frame, 96);
  const { width, height } = image;
  let data = image.data.slice();
  let scratch = new Uint8ClampedArray(data.length);
  const radius = Math.max(1, Math.round(Math.max(width, height) * .065));
  for (const vertical of [false, true, false, true, false, true]) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        for (let channel = 0; channel < 4; channel++) {
          let sum = 0;
          for (let offset = -radius; offset <= radius; offset++) {
            const mx = vertical ? x : Math.max(0, Math.min(width - 1, x + offset));
            const my = vertical ? Math.max(0, Math.min(height - 1, y + offset)) : y;
            sum += data[(my * width + mx) * 4 + channel];
          }
          scratch[(y * width + x) * 4 + channel] = sum / (radius * 2 + 1);
        }
      }
    }
    [data, scratch] = [scratch, data];
  }
  const coverX = Math.min(1, aspect / (width / height)) * .9;
  const coverY = Math.min(1, (width / height) / aspect) * .9;
  return (x: number, y: number): RGB => {
    const offset = (Math.floor((.5 + (y - .5) * coverY) * height) * width +
      Math.floor((.5 + (x - .5) * coverX) * width)) * 4;
    const alpha = data[offset + 3] / 255;
    return [data[offset] * alpha * .85 + 20, data[offset + 1] * alpha * .85 + 23, data[offset + 2] * alpha * .85 + 30];
  };
}

function fillTexture(frame: ImageData, sample: (x: number, y: number, row: number, col: number) => RGB, grain: boolean) {
  const { width, height, data } = frame;
  const edge = grain ? 500 : 160;
  const cols = Math.min(width, edge);
  const rows = Math.min(height, edge);
  const texture = new Uint8ClampedArray(cols * rows * 3);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) texture.set(sample(x / cols, y / rows, y, x), (y * cols + x) * 3);
  }
  // Interpolate the small texture once per scanline and across the output.
  const row = new Float32Array(cols * 3);
  const columns = new Uint32Array(width);
  const weights = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const position = x / width * (cols - 1);
    columns[x] = Math.floor(position) * 3;
    weights[x] = position - Math.floor(position);
  }
  for (let y = 0; y < height; y++) {
    const position = y / height * (rows - 1);
    const first = Math.floor(position) * row.length;
    const next = Math.min(texture.length - row.length, first + row.length);
    const mix = position - Math.floor(position);
    for (let i = 0; i < row.length; i++) row[i] = texture[first + i] * (1 - mix) + texture[next + i] * mix;
    let offset = y * width * 4;
    for (let x = 0; x < width; x++, offset += 4) {
      const i = columns[x];
      const j = Math.min(row.length - 3, i + 3);
      const t = weights[x];
      data[offset] = row[i] + (row[j] - row[i]) * t;
      data[offset + 1] = row[i + 1] + (row[j + 1] - row[i + 1]) * t;
      data[offset + 2] = row[i + 2] + (row[j + 2] - row[i + 2]) * t;
      data[offset + 3] = 255;
    }
  }
}

type BackgroundOptions = Pick<BeautifyOptions, 'background' | 'preset' | 'colors' | 'threeColors' | 'angle' |
  'abstract' | 'palette' | 'seed' | 'fromImage' | 'solid'>;

export function paintBeautifyBackground(frame: ImageData, source: ImageData, options: BackgroundOptions) {
  switch (options.background) {
    case 'transparent': return;
    case 'solid': {
      const color = new Uint32Array(new Uint8Array([...rgb(options.solid), 255]).buffer)[0];
      new Uint32Array(frame.data.buffer).fill(color);
      return;
    }
    case 'image':
      if (options.fromImage === 'colors') linear(frame, dominantColors(source), 135);
      else fillTexture(frame, blurredImage(source, frame.width / frame.height), false);
      return;
    case 'abstract':
      fillTexture(frame, artwork(abstractPalettes[options.palette].map(rgb), options.abstract, options.seed), options.abstract === 'grain');
      return;
    case 'gradient': {
      if (options.preset === 'custom') {
        linear(frame, options.colors.slice(0, options.threeColors ? 3 : 2).map(rgb), options.angle);
        return;
      }
      const preset = gradientPresets[options.preset];
      if ('angle' in preset) linear(frame, preset.colors.map(rgb), preset.angle);
      else fillTexture(frame, artwork(preset.colors.map(rgb), 'mesh', 0), false);
    }
  }
}
