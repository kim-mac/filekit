import { platforms, socialPresets, type Platform } from './presets';

const storageKey = 'filekit-social-platform';
type PlatformStorage = Pick<Storage, 'getItem' | 'setItem'>;

function platformId(value: string | null | undefined): Platform | undefined {
  return value && Object.hasOwn(platforms, value) ? value as Platform : undefined;
}

export function savePlatform(platform: Platform, storage: () => PlatformStorage = () => window.localStorage) {
  try { storage().setItem(storageKey, platform); } catch { /* The picker still works for this visit. */ }
}

export function socialSelection(search: string, fallback?: { platform?: Platform; tool?: string },
  storage: () => PlatformStorage = () => window.localStorage) {
  const query = new URLSearchParams(search);
  const requested = platformId(query.get('platform'));
  let platform = requested ?? fallback?.platform;
  if (!platform) {
    try { platform = platformId(storage().getItem(storageKey)); } catch { /* Use the platform picker. */ }
  }
  const tool = requested ? query.get('tool') : fallback?.tool;
  const tools = platform && socialPresets[platform];
  return { platform, tool: tools ? (tools.find(preset => preset.id === tool) ?? tools[0]).id : undefined };
}
