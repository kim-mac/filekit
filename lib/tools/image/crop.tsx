import { centeredCrop } from '../../core/crop-bounds';
import { Crop } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { EditCommand, ToolDefinition } from '../../core/contracts';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';
import { editGeometry, fullBounds, geometrySize, isOrientation, orientedSize, type Bounds, type Orientation, type Size } from './geometry';

const CropOptionsPanel = lazyEngine('image', () => import('./crop-panel'));

export const cropPresets = { Free: 0, '1:1': 1, '4:5': 4 / 5, '16:9': 16 / 9, '9:16': 9 / 16 } as const;
export type CropPreset = keyof typeof cropPresets;

export function circleCrop(size: Size): CropOptions {
  return { shape: 'circle', preset: '1:1', orientation: 1, bounds: centeredCrop(size, 1) };
}

export function isCircle(command: EditCommand) {
  return command.toolId === 'crop' && (command.options as CropOptions).shape === 'circle';
}

export interface CropOptions {
  readonly shape?: 'rectangle' | 'circle';
  readonly bounds: Bounds;
  readonly orientation: Orientation;
  readonly preset?: CropPreset;
}

export const cropTool: ToolDefinition<ImageState, CropOptions, ImageState, ImageToolContext> = {
  id: 'crop',
  name: 'Crop',
  description: 'Trim the image to a specific area or aspect ratio.',
  category: 'image',
  icon: Crop,
  OptionsPanel: CropOptionsPanel,
  defaultOptions: { bounds: fullBounds, orientation: 1 },
  parseOptions(value) {
    if (typeof value !== 'object' || value === null) throw new Error('Invalid crop options.');
    const { bounds, orientation, preset, shape } = value as Partial<CropOptions>;
    if ((shape !== undefined && shape !== 'rectangle' && shape !== 'circle') || !isOrientation(orientation) || !bounds ||
      ![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite) ||
      bounds.left < 0 || bounds.top < 0 || bounds.right > 1 || bounds.bottom > 1 ||
      bounds.left >= bounds.right || bounds.top >= bounds.bottom ||
      (preset !== undefined && !Object.hasOwn(cropPresets, preset))) {
      throw new Error('Crop bounds must describe a non-empty area within the image.');
    }
    return { ...(shape && { shape }), bounds: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom }, orientation, preset };
  },
  async apply(input, { bounds, orientation, shape }) {
    if (shape === 'circle') {
      // Snap both axes to the same pixel count after a fractional drag.
      const { width, height } = orientedSize(geometrySize(input.geometry), orientation);
      const edge = Math.max(1, Math.min(width, height, Math.round((bounds.right - bounds.left) * width)));
      const x = Math.min(width - edge, Math.round(bounds.left * width));
      const y = Math.min(height - edge, Math.round(bounds.top * height));
      bounds = { left: x / width, top: y / height, right: (x + edge) / width, bottom: (y + edge) / height };
    }
    return { ...input, geometry: editGeometry(input.geometry, bounds, orientation) };
  },
};
