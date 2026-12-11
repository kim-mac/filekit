import { Stamp } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';
import { defaultWatermark, hasWatermark, parseWatermarkOptions, type WatermarkOptions } from './watermark-options';

export const watermarkTool: ToolDefinition<ImageState, WatermarkOptions, ImageState, ImageToolContext> = {
  id: 'watermark',
  name: 'Watermark',
  description: 'Add a text or logo watermark to one image or a batch.',
  category: 'image',
  icon: Stamp,
  OptionsPanel: lazyEngine('image', () => import('./watermark-panel')),
  defaultOptions: defaultWatermark(),
  parseOptions: parseWatermarkOptions,
  getApplyError: options => hasWatermark(options) ? undefined : options.mode === 'text' ? 'Enter watermark text.' : 'Choose a logo file.',
  async prepareOptions(value, context, signal, report) {
    const { logo, ...settings } = value;
    const options = { ...settings, logo: value.mode === 'logo' ? logo : undefined };
    await context.preparePreview({ toolId: 'watermark', options }, signal, report);
    return options;
  },
  async apply(input, options) {
    return { ...input, watermarkEdit: options };
  },
};
