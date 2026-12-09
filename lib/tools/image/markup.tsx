import { Shapes } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';
import { defaultMarkup, markupVisible, parseMarkup, type MarkupOptions } from './markup-options';

export const markupTool: ToolDefinition<ImageState, MarkupOptions, ImageState, ImageToolContext> = {
  id: 'markup',
  name: 'Markup',
  description: 'Draw shapes, arrows, highlights, and numbered callouts on an image.',
  category: 'image',
  icon: Shapes,
  OptionsPanel: lazyEngine('image', () => import('./markup-panel')),
  defaultOptions: defaultMarkup,
  parseOptions: parseMarkup,
  getApplyError: ({ items }) => items.some(markupVisible) ? undefined : 'Add a visible markup item before applying.',
  async prepareOptions(options, context, signal, report) {
    await context.preparePreview({ toolId: 'markup', options }, signal, report);
    return options;
  },
  async apply(input, options) {
    return { ...input, markupEdit: options };
  },
};
