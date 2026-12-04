import { sanitizeBaseName } from '../../core/file-name';
import { defaultConvertOptions, type ResolvedOutput } from '../../tools/image/formats';
import type { VideoImageJob, VideoResult } from '../../video/types';
import { createBlobZip } from '../blob-zip';
import { encodeImage } from '../image/codecs';
import { gifAnimation, webpAnimation } from './animation-mux';

export interface VideoImageReader {
  readonly width: number;
  readonly height: number;
  readonly duration: number;
  framesAt(times: Iterable<number>, width: number): AsyncIterable<ImageData>;
}

function sampleCount(duration: number, interval: number) {
  return Math.max(1, Math.ceil(duration / interval - 1e-9));
}

function* samplingTimes(start: number, interval: number, count: number) {
  for (let index = 0; index < count; index++) yield start + index * interval;
}

function requireFrames(completed: number, count: number) {
  if (completed !== count) throw new Error('Some video frames could not be decoded. Choose a different time range or try another video.');
}

async function animate(reader: VideoImageReader, job: Extract<VideoImageJob, { kind: 'animation' }>, name: string, progress: (fraction: number) => void) {
  const { format, fps, loop, width, start, end } = job;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > reader.duration) {
    throw new Error('Choose a start and end time within the video.');
  }
  if (!Number.isFinite(fps) || fps < 1 || fps > 50) throw new Error('Choose a frame rate between 1 and 50 FPS.');
  const height = Math.max(1, Math.round(width * reader.height / reader.width));
  const maxEdge = format === 'gif' ? 65_535 : 16_383;
  if (!Number.isSafeInteger(width) || width < 1 || width > maxEdge || height > maxEdge) {
    throw new Error(`Choose a smaller width for the ${format.toUpperCase()} animation.`);
  }

  const interval = 1 / fps;
  const count = sampleCount(end - start, interval);
  const animation = format === 'gif' ? gifAnimation(width, height, loop) : webpAnimation(width, height, loop);
  let completed = 0;
  for await (const frame of reader.framesAt(samplingTimes(start, interval, count), width)) {
    if (frame.width !== width || frame.height !== height) throw new Error('The decoded frames have an unexpected size.');
    const duration = Math.min(interval, end - start - completed * interval);
    const encoded = await encodeImage(frame, { ...defaultConvertOptions, format });
    await animation.add(encoded, duration);
    progress(++completed / count);
  }
  requireFrames(completed, count);
  return { blob: animation.finish(), name: `${name}.${format}` };
}

async function extract(reader: VideoImageReader, job: Extract<VideoImageJob, { kind: 'frames' }>, name: string, progress: (fraction: number) => void) {
  const format = job.format === 'jpg' ? 'jpeg' : 'png';
  const options = { ...defaultConvertOptions, format } satisfies ResolvedOutput;
  if (job.mode === 'current') {
    if (!Number.isFinite(job.time) || job.time < 0 || job.time > reader.duration) throw new Error('Choose a time within the video.');
    for await (const frame of reader.framesAt([job.time], reader.width)) {
      const blob = await encodeImage(frame, options);
      progress(1);
      return { blob, name: `${name}-frame.${job.format}` };
    }
    throw new Error('No video frame could be decoded at the selected time.');
  }

  if (!Number.isFinite(job.interval) || job.interval <= 0) throw new Error('Enter a frame interval greater than zero.');
  const count = sampleCount(reader.duration, job.interval);
  if (count > 0xffff) throw new Error('This interval would create too many frames for a ZIP. Choose a longer interval.');
  const zip = createBlobZip();
  const digits = Math.max(4, String(count).length);
  const nameBytes = new TextEncoder().encode(`${name}-frame-${'0'.repeat(digits)}.${job.format}`).length;
  if (nameBytes > 0xffff) throw new Error('Choose a shorter output file name.');
  let size = 22; // ZIP's end-of-directory record.
  let completed = 0;
  for await (const frame of reader.framesAt(samplingTimes(0, job.interval, count), reader.width)) {
    const blob = await encodeImage(frame, options);
    size += blob.size + 92 + 2 * nameBytes; // Local header, data descriptor, and central directory entry.
    if (size > 0xffffffff) throw new Error('These frames are too large for a ZIP. Choose a longer interval.');
    const sequence = String(++completed).padStart(digits, '0');
    await zip.add(`${name}-frame-${sequence}.${job.format}`, blob);
    progress(completed / count);
  }
  requireFrames(completed, count);
  return { blob: zip.finish(), name: `${name}-frames.zip` };
}

export function exportVideoImages(reader: VideoImageReader, job: VideoImageJob, baseName: string, progress: (fraction: number) => void): Promise<VideoResult> {
  const name = sanitizeBaseName(baseName) || 'video';
  return job.kind === 'animation' ? animate(reader, job, name, progress) : extract(reader, job, name, progress);
}
