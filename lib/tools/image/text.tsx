import { Type } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';
import { defaultTextOptions, fallbackTextFont, hasText, parseTextOptions, type TextOptions } from './text-options';

export const textTool: ToolDefinition<ImageState, TextOptions, ImageState, ImageToolContext> = {
  id: 'text',
  name: 'Text',
  description: 'Add styled captions, labels, and headlines to an image.',
  category: 'image',
  icon: Type,
  OptionsPanel: lazyEngine('image', () => import('./text-panel')),
  defaultOptions: defaultTextOptions,
  parseOptions: parseTextOptions,
  getApplyError: ({ layers }) => layers.some(hasText) ? undefined : 'Add a visible text layer before applying.',
  async prepareOptions(options, context, signal, report) {
    const layers = await Promise.all(options.layers.filter(hasText).map(async layer => {
      const shape = await context.shapeText?.(layer);
      return shape?.fallback ? { ...layer, font: { id: fallbackTextFont[0] } } : layer;
    }));
    const value = { layers };
    await context.preparePreview({ toolId: 'text', options: value }, signal, report);
    return value;
  },
  async apply(input, options) {
    return { ...input, textEdit: options };
  },
};
