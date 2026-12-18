export const origin = 'https://filekit.xyz';
export const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign'] as const;
export const campaignValue = /^[a-zA-Z0-9_-]{1,64}$/;
const extensions = new Set(('jpg jpeg jfif png gif webp avif heic heif bmp tiff tif svg ico jxl raw dng pdf zip txt md docx pptx html ' +
  'mp4 m4v mov webm mkv avi mpg mpeg ogv mp3 wav flac aac m4a ogg opus oga aiff aif wma caf csv tsv xls xlsx json jsonl ndjson ods unknown').split(' '));

export function extension(name: string) {
  const suffix = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  return suffix && extensions.has(suffix) ? suffix : 'unknown';
}

export function valid(event: Record<string, unknown>) {
  const { type, path, referrer, device, category, tool } = event;
  const fields = ['type', 'path', 'referrer', 'device', ...campaignKeys];
  if (type === 'tool') {
    fields.push('category', 'tool', 'in', 'out');
    if (!['image', 'audio', 'video', 'pdf', 'social', 'data'].includes(String(category)) ||
        typeof tool !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(String(tool)) ||
        !extensions.has(String(event.in)) || !extensions.has(String(event.out))) return false;
  } else if (type !== 'pageview') return false;

  return Object.entries(event).every(([key, value]) => fields.includes(key) && typeof value === 'string') &&
    typeof path === 'string' && path.length <= 200 && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$/.test(path) &&
    typeof referrer === 'string' && referrer.length <= 253 &&
    (!referrer || (/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(referrer) &&
      referrer.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))) &&
    ['desktop', 'mobile', 'tablet'].includes(String(device)) &&
    campaignKeys.every(key => !(key in event) || campaignValue.test(String(event[key])));
}
