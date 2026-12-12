import { fillBounds, fitPlacement, gridSlices, slices } from '../../social/layout';
import { parseSocialOptions, socialComposition, type Framing, type SocialOptions } from '../../social/options';
import type { SocialTool } from '../../social/presets';
import { defaultBeautify } from '../../tools/image/beautify-options';
import { defaultConvertOptions, outputName, type ResolvedOutput } from '../../tools/image/formats';
import { editGeometry, fitWithinEdge, fullGeometry, type Size } from '../../tools/image/geometry';
import { paintBeautifyBackground } from './beautify-background';
import { composeBeautify } from './beautify';
import { decodeImage, encodeImage } from './codecs';
import { renderEditedFrame, zipCompressed } from './pipeline';
import { placeRaster, renderGeometry, resizeRaster } from './pixels';
import type { ImageExport, ImageRequest, ProgressCallback } from './types';

export type SocialEdit = { tool: SocialTool; options: SocialOptions };
export type SocialSource = ImageRequest & SocialEdit & { size: Size; output: ResolvedOutput; previewBlob?: Blob };
export type SocialRequest = { sources: readonly SocialSource[]; preview?: boolean };

export function trimUniformEdges(source: ImageData) {
  const { data, width, height } = source;
  let left = 0, top = 0, right = width, bottom = height;
  function uniform(start: number, step: number, length: number, edge: number) {
    const origin = edge * 4;
    for (let offset = start; offset < start + step * length; offset += step) {
      for (let channel = 0; channel < 4; channel++) {
        if (Math.abs(data[offset * 4 + channel] - data[origin + channel]) > 12) return false;
      }
    }
    return true;
  }
  while (top < bottom && uniform(top * width, 1, width, 0)) top++;
  if (top === bottom) return source;
  while (bottom > top + 1 && uniform((bottom - 1) * width, 1, width, (height - 1) * width)) bottom--;
  while (left < right - 1 && uniform(top * width + left, width, bottom - top, top * width)) left++;
  while (right > left + 1 && uniform(top * width + right - 1, width, bottom - top, top * width + width - 1)) right--;
  if (right - left < 2 || bottom - top < 2) return source;
  return renderGeometry(source, { bounds: { left, top, right, bottom }, orientation: 1 });
}

function frameImage(source: ImageData, size: Size, options: Framing) {
  if (options.mode === 'fill') {
    const geometry = editGeometry(fullGeometry(source), fillBounds(source, size, options.position), 1);
    return resizeRaster(renderGeometry(source, geometry), size);
  }
  const output = new ImageData(size.width, size.height);
  paintBeautifyBackground(output, source, { ...defaultBeautify,
    background: options.background === 'blur' ? 'image' : 'solid', fromImage: 'blur', solid: options.color });
  placeRaster(output, source, fitPlacement(source, size), true);
  return output;
}

export async function renderSocial({ sources, preview }: SocialRequest, progress: ProgressCallback): Promise<ImageExport> {
  const images: ImageExport[] = [];
  for (const [index, request] of sources.entries()) {
    const { tool, size, output, previewBlob } = request;
    const options = parseSocialOptions(tool, request.options);
    if (options.kind === 'card' && options.style.background === 'custom-image' && !options.style.customImage) {
      throw new Error('Choose a background image for this card.');
    }
    const report: Parameters<typeof renderEditedFrame>[1] = stage => progress({ stage, id: request.id, index: index + 1, total: sources.length });
    const layout = socialComposition(tool, options, size);
    report('Decoding');
    const original = preview && previewBlob ? (await decodeImage(previewBlob)).frame : await renderEditedFrame(request, report);
    report(preview ? 'Rendering preview' : 'Applying edits');
    const target = preview ? fitWithinEdge(layout, 1200) : layout;
    const frame = options.kind === 'card' ? await composeBeautify(trimUniformEdges(original), original, {
      ...options.style, canvas: 'custom', scale: 1, customWidth: layout.width, customHeight: layout.height,
    }, preview ? 1200 : undefined) : frameImage(original, target, options);
    report('Encoding');
    if (preview) return { name: 'preview.png', blob: await encodeImage(frame, defaultConvertOptions) };
    if (options.kind === 'grid' || options.kind === 'carousel') {
      const parts = options.kind === 'grid' ? gridSlices(layout.rows, layout.tile) : slices(layout.columns, 1, layout.tile);
      for (const { number, x, y, width, height } of parts) {
        progress({ stage: 'Encoding', id: request.id, index: number, total: parts.length });
        const tile = renderGeometry(frame, { orientation: 1, bounds: { left: x, top: y, right: x + width, bottom: y + height } });
        images.push({ name: outputName(String(number).padStart(String(parts.length).length, '0'), output.format), blob: await encodeImage(tile, output) });
      }
      if (options.kind === 'grid') images.push({ name: 'README.txt', blob: new Blob([
        'Post the tiles one at a time in filename order, starting with 1.\n',
        'Start at the bottom right of the intended grid. Move right to left, then repeat for the row above.\n',
        'Keep the tiles together in your posting sequence so the finished image lines up.\n',
      ]) });
      return { name: options.kind === 'grid' ? 'instagram-grid.zip' : 'instagram-carousel.zip', blob: await zipCompressed(images, progress) };
    }
    images.push({ name: outputName(request.original.name, output.format, request.baseName), blob: await encodeImage(frame, output) });
  }
  return images.length === 1 ? images[0] : { name: 'social-images.zip', blob: await zipCompressed(images, progress) };
}
