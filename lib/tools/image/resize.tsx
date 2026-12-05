import { Scan } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import { isMobileDevice } from '../../core/device';
import type { ToolDefinition } from '../../core/contracts';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';
import { fitWithinEdge, type Size } from './geometry';
import { upscaleLimits } from './upscale-options';

const ResizePanel = lazyEngine('image', () => import('./resize-panel'));

export function resizeLimitError({ width, height }: Size, mobile: boolean) {
  const { edge, pixels } = upscaleLimits(mobile);
  if (width <= edge && height <= edge && width * height <= pixels) return;
  return `Choose up to ${pixels / 1_000_000} MP and ${edge.toLocaleString('en-US')} px per side on this device.`;
}

export const resizeTool: ToolDefinition<ImageState, Size, ImageState, ImageToolContext> = {
  id: 'resize',
  name: 'Resize',
  description: 'Change the image’s pixel dimensions for social posts, upload limits, smaller files, or exact sizes like 512 × 512.',
  category: 'image',
  icon: Scan,
  OptionsPanel: ResizePanel,
  defaultOptions: { width: 1, height: 1 },
  parseOptions(value) {
    const { width, height } = (value ?? {}) as Size;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
      throw new Error('Width and height must be positive whole numbers.');
    }
    return { width, height };
  },
  getApplyError(size, context) {
    const result = context.exportMaxEdge ? fitWithinEdge(size, context.exportMaxEdge) : size;
    if (result.width === context.size.width && result.height === context.size.height) return 'Choose a new size.';
    return resizeLimitError(size, isMobileDevice());
  },
  async prepareOptions(size, context, signal, report) {
    await context.preparePreview({ toolId: 'resize', options: size }, signal, report);
    return size;
  },
  async apply(input, options) {
    const error = resizeLimitError(options, false);
    if (error) throw new Error(error);
    return { ...input, resizeEdit: options };
  },
};
