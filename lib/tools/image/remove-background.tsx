import { Scissors } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import { loadPageEngine } from '../../core/page-engine';
import type { ToolDefinition } from '../../core/contracts';
import { backgroundModel } from './background-model';
import { defaultBackground, parseBackground, type BackgroundOptions } from './background-options';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';

const RemoveBackgroundOptionsPanel = lazyEngine('image', () => import('./remove-background-panel'));

export const removeBackgroundTool: ToolDefinition<ImageState, BackgroundOptions, ImageState, ImageToolContext> = {
  id: 'remove-background',
  name: 'Remove background',
  description: 'Keep the subject and change what appears behind it.',
  category: 'image',
  icon: Scissors,
  rememberOptions: true,
  defaultOptions: defaultBackground,
  parseOptions: parseBackground,
  OptionsPanel: RemoveBackgroundOptionsPanel,
  mayTakeAMinute(options, { size, original, aiResults }) {
    const model = backgroundModel();
    return (!options.mask || (options.mask.requestedModel ?? 'auto') !== model) &&
      aiResults.background?.mask.requestedModel !== model && (size.width * size.height >= 8_000_000 || (original?.size ?? 0) >= 8_000_000);
  },
  async prepareOptions(options, { original, aiResults, releaseImageMemory, backgroundSource }, signal, report) {
    const model = backgroundModel();
    if (options.mask && (options.mask.requestedModel ?? 'auto') === model) return options;
    if (!original) throw new Error('Add an image to remove its background.');
    const { generateBackgroundMask } = await loadPageEngine('background removal', () => import('../../workers/bg0/client'));
    const mask = await generateBackgroundMask(backgroundSource ? () => backgroundSource(signal, report) : original,
      model, aiResults, releaseImageMemory, signal, report);
    return { ...options, mask };
  },
  async apply(input, options) {
    if (!options.mask) throw new Error('Generate a background mask before applying this edit.');
    return { ...input, backgroundEdit: options, backgroundAfterBlur: input.blurEdits?.length };
  },
};
