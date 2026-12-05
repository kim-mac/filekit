import { expose, releaseProxy } from 'comlink';
import { exportAudio, exportZip, inspect, preview, thumbnail } from './audio/pipeline';
import type { AudioProgress, AudioWorkerApi } from './audio/protocol';

async function run<T>(report: AudioProgress, work: (publish: AudioProgress) => Promise<T>) {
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
    const callback = report as AudioProgress & { [releaseProxy]?: () => void };
    callback[releaseProxy]?.();
  }
}

expose({
  inspect: (file, report) => run(report, publish => inspect(file, publish)),
  thumbnail: (source, report) => run(report, publish => thumbnail(source, publish)),
  preview: (source, mobile, report) => run(report, publish => preview(source, mobile, publish)),
  exportAudio: (request, report) => run(report, publish => exportAudio(request, publish)),
  exportZip: (requests, report) => run(report, publish => exportZip(requests, publish)),
} satisfies AudioWorkerApi);
