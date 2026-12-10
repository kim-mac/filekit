import { expose, releaseProxy } from 'comlink';
import type { VideoProgress, VideoWorkerApi } from '../video/types';
import { inspect, stepVideoFrame } from './video/input';
import { exportVideo, exportZip, preview, thumbnail } from './video/pipeline';
import { snapTrim } from './video/remux';
import { openAudio } from './audio/codecs';

const codecRoot = new URL('.', globalThis.location.href).pathname;
const codecFile = /^[\w.-]+\.(?:js|mjs|wasm)$/;
const load = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (resource, init) => {
  const request = new Request(resource, init);
  const url = new URL(request.url);
  if (request.method !== 'GET' || request.body || url.origin !== globalThis.location.origin ||
    url.search || url.hash || !url.pathname.startsWith(codecRoot) || !codecFile.test(url.pathname.slice(codecRoot.length))) {
    throw new Error('The video worker can only load same-origin static codecs.');
  }
  return load(request, { redirect: 'error' });
};

async function run<T>(report: VideoProgress, work: (publish: VideoProgress) => Promise<T>) {
  let last = 0;
  let previous = '';
  try {
    return await work(update => {
      const now = performance.now();
      const key = `${update.index}:${update.step}:${update.message}`;
      if (key === previous && now - last < 100 && update.fraction !== 1) return;
      previous = key;
      last = now;
      report(update);
    });
  } finally {
    (report as VideoProgress & { [releaseProxy]?: () => void })[releaseProxy]?.();
  }
}

expose({
  inspect: (file, report) => run(report, publish => inspect(file, publish)),
  async audioDuration(file) {
    const audio = await openAudio(file);
    try { return audio.info.duration; }
    finally { audio.dispose(); }
  },
  snapTrim: (source, options, report) => run(report, publish => snapTrim(source, options, publish)),
  preview: (source, report) => run(report, publish => preview(source, publish)),
  thumbnail,
  stepFrame: stepVideoFrame,
  exportVideo: (request, report) => run(report, publish => exportVideo(request, publish)),
  exportZip: (requests, report) => run(report, publish => exportZip(requests, publish)),
} satisfies VideoWorkerApi);
