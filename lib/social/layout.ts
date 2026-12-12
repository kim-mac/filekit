import { centeredCrop } from '../core/crop-bounds';
import { contain } from '../tools/image/composition';
import type { Bounds, Size } from '../tools/image/geometry';
import { instagramTileSizes } from './presets';

export type TileShape = keyof typeof instagramTileSizes;
export type CropPosition = { x: number; y: number };
export const center: CropPosition = { x: .5, y: .5 };
export const unit = (value: number) => Math.min(1, Math.max(0, value));

export function fillBounds(source: Size, output: Size, position: CropPosition): Bounds {
  const crop = centeredCrop(source, output.width / output.height);
  const width = crop.right - crop.left;
  const height = crop.bottom - crop.top;
  const left = (1 - width) * position.x;
  const top = (1 - height) * position.y;
  return { left, top, right: left + width, bottom: top + height };
}

export function fitPlacement(source: Size, output: Size) {
  return contain(source, output.width, output.height);
}

export function gridSlices(rows: number, tile: Size) {
  return slices(3, rows, tile).reverse().map((slice, index) => ({ ...slice, number: index + 1 }));
}

export function carouselCount(source: Size, tile: Size) {
  return Math.max(2, Math.min(10, Math.round((source.width / source.height) / (tile.width / tile.height))));
}

export function slices(columns: number, rows: number, tile: Size) {
  return Array.from({ length: columns * rows }, (_, i) => ({
    ...tile, x: i % columns * tile.width, y: Math.floor(i / columns) * tile.height, number: i + 1,
  }));
}
