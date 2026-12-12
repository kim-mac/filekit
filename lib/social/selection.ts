import { platforms, socialPresets, type Platform } from './presets';

const storageKey = 'filekit-social-platform';
type PlatformStorage = Pick<Storage, 'getItem' | 'setItem'>;

function platformId(value: string | null | undefined): Platform | undefined {
  return value && Object.hasOwn(platforms, value) ? value as Platform : undefined;
}

export function savePlatform(platform: Platform, storage: () => PlatformStorage = () => window.localStorage) {
  try { storage().setItem(storageKey, platform); } catch { /* Keep the in-memory selection. */ }
}

export function socialSelection(search: string, fallback?: { platform?: Platform; tool?: string },
  storage: () => PlatformStorage = () => window.localStorage) {
  const query = new URLSearchParams(search);
  const requested = platformId(query.get('platform'));
  let platform = requested ?? fallback?.platform;
  if (!platform) {
    try { platform = platformId(storage().getItem(storageKey)); } catch { /* Use X as the default. */ }
  }
  platform ??= 'x';
  const tool = requested ? query.get('tool') : fallback?.tool;
  const tools = socialPresets[platform];
  return { platform, tool: (tools.find(preset => preset.id === tool) ?? tools[0]).id };
}
