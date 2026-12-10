import { SlidersHorizontal } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import { defaultAdjust, hasAdjustments, parseAdjust, type AdjustOptions } from './adjust-options';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';

export const adjustTool: ToolDefinition<ImageState, AdjustOptions, ImageState, ImageToolContext> = {
  id: 'adjust',
  name: 'Adjust',
  description: 'Fix light and color, or apply a filter.',
  category: 'image',
  icon: SlidersHorizontal,
  OptionsPanel: lazyEngine('image', () => import('./adjust-panel')),
  defaultOptions: defaultAdjust,
  parseOptions: parseAdjust,
  getApplyError: options => hasAdjustments(options) ? undefined : 'Choose a filter or change an adjustment.',
  async prepareOptions(options, context, signal, report) {
    await context.preparePreview({ toolId: 'adjust', options }, signal, report);
    return options;
  },
  async apply(input, options) {
    return { ...input, adjustEdit: options };
  },
};
