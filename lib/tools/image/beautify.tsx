import { Sparkles } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import { defaultBeautify, parseBeautify, type BeautifyOptions } from './beautify-options';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';

export const beautifyTool: ToolDefinition<ImageState, BeautifyOptions, ImageState, ImageToolContext> = {
  id: 'beautify',
  name: 'Beautify',
  description: 'Give a screenshot or image a backdrop, rounded corners, and a frame.',
  category: 'image',
  icon: Sparkles,
  OptionsPanel: lazyEngine('image', () => import('./beautify-panel')),
  defaultOptions: defaultBeautify,
  parseOptions: parseBeautify,
  async prepareOptions(options, context, signal, report) {
    const value = { ...options, mobile: context.mobile ?? false };
    await context.preparePreview({ toolId: 'beautify', options: value }, signal, report);
    return value;
  },
  async apply(input, options) {
    return { ...input, beautifyEdit: options };
  },
};
