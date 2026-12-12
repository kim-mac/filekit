import { Columns2, Crop, Grid3X3, Image, ScanFace } from 'lucide-react';
import { createElement, lazy } from 'react';
import { CategoryRegistry } from '../../core/registry';
import { defaultSocialOptions, parseSocialOptions, type SocialOptions } from '../../social/options';
import { platforms, socialPresets, type Platform } from '../../social/presets';
import type { SocialEdit } from '../../workers/image/social';

export interface SocialToolContext {
  disabled: boolean;
  update: (options: SocialOptions) => void;
  applyToAll?: () => void;
}

const SocialOptionsPanel = lazy(() => import('./panels').then(module => ({ default: module.SocialOptionsPanel })));

function registerPlatform(platform: Platform) {
  const registry = new CategoryRegistry<SocialEdit | undefined, SocialToolContext>('social');
  for (const tool of socialPresets[platform]) {
    registry.register({
      id: tool.id, name: tool.name, category: 'social',
      icon: tool.kind === 'grid' ? Grid3X3 : tool.kind === 'carousel' ? Columns2 : tool.kind === 'card' ? Image
        : tool.id === 'profile-photo' ? ScanFace : Crop,
      defaultOptions: defaultSocialOptions(tool), actionLabel: false,
      parseOptions: value => parseSocialOptions(tool, value),
      OptionsPanel: ({ value, context }) => createElement(SocialOptionsPanel, { value, context, preset: tool }),
      apply: async (_, options) => ({ tool, options }),
    });
  }
  return registry;
}

export const socialTools = Object.fromEntries((Object.keys(platforms) as Platform[])
  .map(platform => [platform, registerPlatform(platform)])) as Record<Platform, ReturnType<typeof registerPlatform>>;
