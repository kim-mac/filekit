function waitForVideo(video: HTMLVideoElement, event: 'loadeddata' | 'seeked', start: () => void, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    function cleanup() {
      video.removeEventListener(event, ready);
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', abort);
    }
    function ready() { cleanup(); resolve(); }
    function failed() { cleanup(); reject(new Error('This video cannot be played in the browser.')); }
    function abort() { cleanup(); reject(signal.reason); }
    video.addEventListener(event, ready);
    video.addEventListener('error', failed);
    signal.addEventListener('abort', abort, { once: true });
    try { start(); } catch (error) { cleanup(); reject(error); }
  });
}

function capture(canvas: HTMLCanvasElement, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<Blob | null>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    try {
      canvas.toBlob(blob => { signal.removeEventListener('abort', abort); resolve(blob); }, 'image/jpeg', .8);
    } catch (error) {
      signal.removeEventListener('abort', abort);
      reject(error);
    }
  });
}

export async function nativeFilmstrip(media: Blob, duration: number, count: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const video = document.createElement('video');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return [];
  const url = URL.createObjectURL(media);
  const local = new AbortController();
  const abort = () => local.abort(signal.reason);
  const timeout = window.setTimeout(() => local.abort(), 3500);
  signal.addEventListener('abort', abort, { once: true });
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const frames: Blob[] = [];
  try {
    await waitForVideo(video, 'loadeddata', () => { video.src = url; }, local.signal);
    if (!video.videoWidth || !video.videoHeight) return frames;
    const ratio = Math.min(1, 192 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
    canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
    const end = Number.isFinite(video.duration) ? Math.min(duration, video.duration) : duration;
    for (let index = 0; index < count; index++) {
      const time = end * index / count;
      if (index > 0 && Math.abs(time - video.currentTime) > 1e-3) {
        await waitForVideo(video, 'seeked', () => { video.currentTime = time; }, local.signal);
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await capture(canvas, local.signal);
      if (blob) frames.push(blob);
    }
  } catch {
    signal.throwIfAborted();
  } finally {
    window.clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
  return frames;
}
