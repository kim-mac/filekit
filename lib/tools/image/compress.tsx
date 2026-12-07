import { Shrink } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import { defaultCompression, parseCompression, type CompressionOptions } from './compress-options';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';

export const compressTool: ToolDefinition<ImageState, CompressionOptions, ImageState, ImageToolContext> = {
  id: 'compress',
  name: 'Compress image',
  description: 'Make images smaller and compare the results before downloading.',
  category: 'image',
  icon: Shrink,
  defaultOptions: defaultCompression,
  parseOptions: parseCompression,
  actionLabel: false,
  OptionsPanel: lazyEngine('image', () => import('./compress-panel')),
  async apply(input) {
    return input;
  },
};
