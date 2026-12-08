import { ScanText } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';
import { defaultImageOcrOptions, parseOcrLanguages, type ImageOcrOptions } from './ocr-options';

export const imageOcrId = 'image-to-text';

export const imageOcrTool: ToolDefinition<ImageState, ImageOcrOptions, ImageState, ImageToolContext> = {
  id: imageOcrId,
  name: 'Image to text',
  description: 'Paste or add an image to extract editable text.',
  category: 'image',
  icon: ScanText,
  OptionsPanel: lazyEngine('image', () => import('./ocr-panel')),
  defaultOptions: defaultImageOcrOptions,
  actionLabel: false,
  parseOptions(value) {
    if (typeof value !== 'object' || value === null) throw new Error('Invalid text recognition settings.');
    const { languages, area, keepLineBreaks } = value as Partial<ImageOcrOptions>;
    const codes = parseOcrLanguages(languages);
    if (!codes.length || (area !== 'whole' && area !== 'selection') || typeof keepLineBreaks !== 'boolean') {
      throw new Error('Select a language, an image area, and a text layout.');
    }
    return { languages: codes, area, keepLineBreaks };
  },
  async apply(image) { return image; },
};
