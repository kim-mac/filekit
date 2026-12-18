import { campaignKeys, campaignValue, extension, origin, valid } from './schema';

function send(details: Record<string, string>) {
  try {
    if (location.origin !== origin || !navigator.onLine || !navigator.sendBeacon ||
        (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl ||
        ['1', 'yes'].includes(navigator.doNotTrack ?? '')) return;

    const params = new URLSearchParams(location.search);
    const event: Record<string, string> = {
      ...details, path: location.pathname,
      referrer: document.referrer ? new URL(document.referrer).hostname : '',
      device: innerWidth < 768 ? 'mobile' : innerWidth < 1024 ? 'tablet' : 'desktop',
    };
    for (const key of campaignKeys) {
      const value = params.get(key);
      if (value && campaignValue.test(value)) event[key] = value;
    }
    if (!valid(event)) return;
    // JSON selects CORS mode for Beacon, preserving Origin under no-referrer.
    navigator.sendBeacon('/api/t', new Blob([JSON.stringify(event)], { type: 'application/json' }));
  } catch { /* Analytics is optional. */ }
}

export function pageview() {
  send({ type: 'pageview' });
}

export function trackExport(category: string, tool: string, input: string, output: string) {
  send({ type: 'tool', category, tool, in: extension(input), out: extension(output) });
}
