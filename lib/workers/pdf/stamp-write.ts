import { concatTransformationMatrix, PDFPage, popGraphicsState, pushGraphicsState, rgb } from 'pdf-lib';
import { pageTransform, viewToPdf, type Point } from '../../tools/pdf/overlay';
import { rotationDegrees } from '../../tools/pdf/pages';
import type { Position, Stamp } from '../../tools/pdf/stamps';
import type { overlayResources } from './overlay-write';

function centerPoint(position: Position | 'center', page: Point, area: Point, margin: number): Point {
  const x = position.endsWith('left') ? margin + area.x / 2
    : position.endsWith('right') ? page.x - margin - area.x / 2 : page.x / 2;
  const y = position.startsWith('top') ? margin + area.y / 2
    : position.startsWith('bottom') ? page.y - margin - area.y / 2 : page.y / 2;
  return { x, y };
}

function tiledPoints(page: Point, item: Point): Point[] {
  const columns = Math.min(5, Math.max(1, Math.floor(page.x / (item.x + 32))));
  const rows = Math.min(8, Math.max(1, Math.floor(page.y / (item.y + 42))));
  return Array.from({ length: rows * columns }, (_, index) => ({
    x: (index % columns + .5) * page.x / columns,
    y: (Math.floor(index / columns) + .5) * page.y / rows,
  }));
}

export async function writeStamps(page: PDFPage, stamps: readonly Stamp[], resources: ReturnType<typeof overlayResources>) {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const left = Math.max(media.x, crop.x);
  const bottom = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  const rotation = rotationDegrees(page.getRotation().angle);
  const swap = rotation % 180 !== 0;
  const size = { width: swap ? top - bottom : right - left, height: swap ? right - left : top - bottom };
  if (size.width <= 0 || size.height <= 0) return;
  const transform = pageTransform([left, bottom, right, top], rotation);
  for (const stamp of stamps) {
    const watermark = stamp.kind === 'watermark' ? stamp.options : undefined;
    const image = watermark?.mode === 'image' && watermark.image ? await resources.image(watermark.image) : undefined;
    const text = stamp.kind === 'number' ? stamp.text : stamp.options.text;
    if (!image && (!text || watermark?.mode === 'image')) continue;
    const font = image ? undefined : await resources.font(stamp.options.font);
    if (font) {
      const characters = new Set(font.getCharacterSet());
      if ([...text].some(char => !characters.has(char.codePointAt(0)!))) {
        throw new Error('The selected PDF font cannot display some characters. Choose another font or change the text.');
      }
    }
    const margin = Math.min(stamp.kind === 'number' ? stamp.options.margin : 24, size.width / 4, size.height / 4);
    const requested = stamp.options.size;
    const desiredWidth = image ? requested : font!.widthOfTextAtSize(text, requested);
    const desiredHeight = image ? requested * image.height / image.width : requested;
    const angle = (watermark?.rotation ?? 0) * Math.PI / 180;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const fit = Math.min(1, (size.width - 2 * margin) / (desiredWidth * cos + desiredHeight * sin),
      (size.height - 2 * margin) / (desiredWidth * sin + desiredHeight * cos));
    const width = desiredWidth * fit;
    const height = desiredHeight * fit;
    const area = { x: width * cos + height * sin, y: width * sin + height * cos };
    const pageSize = { x: size.width, y: size.height };
    const { position } = stamp.options;
    const points = position === 'tiled' ? tiledPoints(pageSize, area) : [centerPoint(position, pageSize, area, margin)];
    const ink = parseInt((watermark?.color ?? '#222222').slice(1), 16);
    const opacity = (watermark?.opacity ?? 100) / 100;
    const radians = angle + rotation * Math.PI / 180;
    const a = Math.cos(radians);
    const b = Math.sin(radians);
    for (const point of points) {
      const origin = viewToPdf(transform, point, { left: 0, top: 0, ...size }, size);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(a, b, -b, a, origin.x, origin.y));
      if (image) page.drawImage(image, { x: -width / 2, y: -height / 2, width, height, opacity });
      else page.drawText(text, { x: -width / 2, y: -height * .3, size: requested * fit, font, opacity,
        color: rgb((ink >> 16) / 255, ((ink >> 8) & 255) / 255, (ink & 255) / 255) });
      page.pushOperators(popGraphicsState());
    }
  }
}
