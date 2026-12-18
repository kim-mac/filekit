import { origin, valid } from '../../lib/analytics/schema';

type Context = {
  request: Request & { cf?: { country?: string } };
  env: {
    FILEKIT_EVENTS?: { writeDataPoint(point: { blobs: string[]; indexes?: string[] }): void };
    ANALYTICS_SALT?: string;
  };
};

async function readEvent(request: Request) {
  if (!request.body || Number(request.headers.get('content-length')) > 1024) return;
  const reader = request.body.getReader();
  const bytes = new Uint8Array(1024);
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > bytes.length) {
      void reader.cancel().catch(() => {});
      return;
    }
    bytes.set(value, size);
    size += value.length;
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
}

async function record({ request, env }: Context) {
  const dataset = env.FILEKIT_EVENTS;
  if (!dataset || request.method !== 'POST' || request.headers.get('origin') !== origin) return;
  const agent = request.headers.get('user-agent') ?? '';
  if (/bot|crawler|spider|headless|curl|wget|lighthouse|slurp|python-requests/i.test(agent)) return;
  const event = await readEvent(request);
  if (!event || !valid(event)) return;

  const ip = request.headers.get('cf-connecting-ip');
  let indexes: string[] | undefined;
  if (ip && env.ANALYTICS_SALT) {
    const day = new Date().toISOString().slice(0, 10);
    const input = JSON.stringify([ip, agent, day, env.ANALYTICS_SALT]);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    indexes = [Array.from(new Uint8Array(digest, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('')];
  }
  dataset.writeDataPoint({
    blobs: [event.type, event.path, event.referrer, event.utm_source ?? '', event.device,
      request.cf?.country ?? '', event.category ?? '', event.tool ?? '', event.in ?? '', event.out ?? ''],
    ...(indexes && { indexes }),
  });
}

export async function onRequest(context: Context) {
  try { await record(context); } catch { /* Drop malformed requests and binding failures silently. */ }
  return new Response(null, { status: 204 });
}
