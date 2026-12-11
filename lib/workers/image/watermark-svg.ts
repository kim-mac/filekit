import { initWasm, Resvg, type ResvgRenderOptions } from '@resvg/resvg-wasm';
import { loadStaticAsset } from '../../core/engine-loader.mjs';
import { versionedAssetPath } from '../../pwa/asset-version.mjs';
import type { Size } from '../../tools/image/geometry';
import { fallbackTextFont } from '../../tools/image/text-options';

let ready: Promise<void> | undefined;
let fallbackFont: Promise<Uint8Array> | undefined;

export function initializeWatermarkSvg(wasm?: Uint8Array<ArrayBuffer>) {
  return ready ??= initWasm(wasm ?? loadStaticAsset('SVG renderer',
    new URL(versionedAssetPath('/workers/resvg.wasm'), location.origin), undefined, { read: response => response.arrayBuffer() }))
    .catch(error => { ready = undefined; throw error; });
}

export async function renderWatermarkSvg(blob: Blob, edge: number, dimensions?: Size) {
  const [source] = await Promise.all([blob.text(), initializeWatermarkSvg()]);
  const font: ResvgRenderOptions['font'] = { loadSystemFonts: false };
  if (/<(?:[\w-]+:)?text\b/i.test(source)) {
    fallbackFont ??= loadStaticAsset('SVG font', new URL(fallbackTextFont[3], location.origin), undefined,
      { read: async response => new Uint8Array(await response.arrayBuffer()) })
      .catch(error => { fallbackFont = undefined; throw error; });
    Object.assign(font, { defaultFontFamily: 'Lato', sansSerifFamily: 'Lato', fontBuffers: [await fallbackFont] });
  }
  if (!dimensions) {
    const svg = new Resvg(source, { font });
    try { dimensions = { width: svg.width, height: svg.height }; } finally { svg.free(); }
  }
  const svg = new Resvg(source, { font, fitTo: { mode: dimensions.width >= dimensions.height ? 'width' : 'height', value: edge } });
  try {
    // External image references remain unresolved. Only embedded data is rendered.
    const render = svg.render();
    try {
      const data = new Uint8ClampedArray(render.pixels);
      for (let index = 0; index < data.length; index += 4) {
        const alpha = data[index + 3];
        if (alpha > 0 && alpha < 255) {
          for (let channel = 0; channel < 3; channel++) data[index + channel] *= 255 / alpha;
        }
      }
      return { frame: new ImageData(data, render.width, render.height), width: dimensions.width, height: dimensions.height };
    } finally { render.free(); }
  } finally { svg.free(); }
}
