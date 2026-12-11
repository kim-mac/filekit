import { AppWindow, Columns2 } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { ToolDefinition } from '../../core/contracts';
import type { ImageToolContext } from './context';
import type { ImageState } from './formats';
import { defaults, type Settings } from './composition';

const shared: ToolDefinition<ImageState, Settings, ImageState, ImageToolContext> = {
  id: 'combine', name: 'Combine', category: 'image', icon: Columns2,
  description: 'Join images in Files order. Drag thumbnails to change the order.',
  OptionsPanel: lazyEngine('image', () => import('./composition-panel')),
  defaultOptions: defaults, actionLabel: false,
  parseOptions(value) {
    const options = value as Settings;
    if (!options || !['side', 'stack', 'grid'].includes(options.layout) ||
      typeof options.transparent !== 'boolean' || !/^#[a-f0-9]{6}$/i.test(options.color) ||
      [[options.gap, 0, 64], [options.columns, 2, 6], [options.padding, 0, 30], [options.radius, 0, 50]]
        .some(([n, min, max]) => !Number.isInteger(n) || n < min || n > max)) throw new Error('Invalid layout settings.');
    return options;
  },
  async apply(image) { return image; },
};

export const combineTool = shared;
export const faviconTool = { ...shared, id: 'favicon', name: 'Favicon', icon: AppWindow,
  description: 'Create a ZIP of website icons from the selected image.' };
