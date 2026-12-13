import { combineLayout, contain, fillBounds, labelLayout, type Settings } from '../../tools/image/composition';
import { defaultConvertOptions, outputName, type ResolvedOutput } from '../../tools/image/formats';
import type { Size } from '../../tools/image/geometry';
import { decodeImage, encodeImage } from './codecs';
import { encodeIco } from './ico';
import { defaultTextLayer } from '../../tools/image/text-options';
import { composeText } from './compose-text';
import { shapeText } from './text-shape';
import { flatten, placeRaster, renderGeometry, roundCorners } from './pixels';
import { renderEditedFrame, zipCompressed } from './pipeline';
import type { ImageRequest, ProgressCallback } from './types';

export interface CompositionRequest {
  kind: 'combine' | 'favicon';
  files: (ImageRequest & { size: Size; previewBlob?: Blob })[];
  settings: Settings;
  output: ResolvedOutput;
  preview?: boolean;
}

export function iconFrame(source: ImageData, size: number, settings: Settings) {
  const frame = new ImageData(size, size);
  const inset = Math.round(size * settings.padding / 100);
  const side = size - inset * 2;
  placeRaster(frame, source, contain(source, side, side, inset, inset));
  if (!settings.transparent) flatten(frame, settings.color);
  if (settings.radius) roundCorners(frame, settings.radius);
  return frame;
}

export async function faviconPack(source: ImageData, settings: Settings, progress: ProgressCallback) {
  const images: Blob[] = [];
  for (const size of [16, 32, 48, 180, 192, 512]) {
    images.push(await encodeImage(iconFrame(source, size, settings), defaultConvertOptions));
  }
  const icons = [192, 512].map(size => ({
    src: 'android-chrome-' + size + 'x' + size + '.png', sizes: size + 'x' + size, type: 'image/png',
  }));
  const tags = [
    '<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48">',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">',
    '<link rel="manifest" href="/site.webmanifest">',
  ];
  return zipCompressed([
    { name: 'favicon.ico', blob: encodeIco([16, 32, 48], images.slice(0, 3)) },
    { name: 'favicon-16x16.png', blob: images[0] },
    { name: 'favicon-32x32.png', blob: images[1] },
    { name: 'apple-touch-icon.png', blob: images[3] },
    ...icons.map(({ src }, i) => ({ name: src, blob: images[i + 4] })),
    { name: 'site.webmanifest', blob: new Blob([JSON.stringify({ icons }, null, 2)]) },
    { name: 'README.txt', blob: new Blob(['Place the files in your site root and paste these tags into <head>.\n\n', tags.join('\n')]) },
  ], progress);
}

export async function compose({ kind, files, settings, output, preview }: CompositionRequest, progress: ProgressCallback) {
  const render = async (index: number) => {
    const file = files[index];
    if (preview && file.previewBlob) return (await decodeImage(file.previewBlob)).frame;
    return renderEditedFrame(file, stage => progress({ stage, id: file.id, index: index + 1, total: files.length }));
  };
  if (kind === 'favicon') {
    const source = await render(0);
    if (preview) {
      const icons = await Promise.all([16, 32, 180].map(size =>
        encodeImage(iconFrame(source, size, settings), defaultConvertOptions)));
      return { name: 'preview.png', blob: icons[2], icons };
    }
    return { name: 'favicon.zip', blob: await faviconPack(source, settings, progress) };
  }
  const plan = combineLayout(files.map(file => file.size), settings, preview ? 1600 : undefined);
  const frame = new ImageData(plan.width, plan.height);
  for (const [index, box] of plan.items.entries()) {
    const source = await render(index);
    if (settings.size === 'match') placeRaster(frame, source, box);
    else if (settings.fit === 'fit') placeRaster(frame, source, contain(source, box.width, box.height, box.x, box.y));
    else placeRaster(frame, renderGeometry(source, { orientation: 1, bounds: fillBounds(source, box) }, 'compact'), box);

    const text = settings.labels && settings.captions[files[index].id]?.trim();
    if (!text) continue;
    const light = settings.style === 'Light pill';
    const pill = settings.style !== 'Plain text with shadow';
    const layer = { ...defaultTextLayer, text, weight: 700 as const, background: pill,
      color: light ? '#171717' : '#ffffff', backgroundColor: light ? '#ffffff' : '#171717' };
    const shape = await shapeText(layer);
    const placement = labelLayout(box, shape.bounds, settings.position, pill);
    await composeText(frame, frame, [{ ...layer, ...placement, shadow: !pill,
      shadowBlur: Math.min(64, placement.size * .08), shadowX: 0, shadowY: placement.size * .04 }], shape);
  }
  if (!settings.transparent) flatten(frame, settings.color);
  const format = preview || settings.transparent ? defaultConvertOptions : output;
  return { name: outputName('combined.png', format.format), blob: await encodeImage(frame, format) };
}
