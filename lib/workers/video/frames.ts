import { VideoSampleSink, type InputVideoTrack, type VideoSample } from 'mediabunny';
import { fadeAt, segmentEnd, videoDuration, type VideoSegment, type VideoState } from '../../video/model';
import type { VideoImageReader } from './image-exports';
import { openVideo } from './input';

export type Dimensions = { width: number; height: number };
export type TrackFor = (segment: VideoSegment) => Promise<InputVideoTrack>;
export type FrameMemory = (bytes: number) => void;
type Bounds = { left: number; top: number; right: number; bottom: number };

export function videoInputs() {
  const sources = new Map<File, Awaited<ReturnType<typeof openVideo>>>();
  return {
    async trackFor({ file }: VideoSegment) {
      let opened = sources.get(file);
      if (!opened) {
        opened = await openVideo(file);
        sources.set(file, opened);
      }
      return opened.track;
    },
    dispose() {
      for (const { input } of sources.values()) input.dispose();
      sources.clear();
    },
  };
}

function undoTurn(x: number, y: number, width: number, height: number, turn: number) {
  switch (turn) {
    case 90: return [y, height - 1 - x];
    case 180: return [width - 1 - x, height - 1 - y];
    case 270: return [width - 1 - y, x];
    default: return [x, y];
  }
}

function unproject(segment: VideoSegment, sample: VideoSample, x: number, y: number) {
  for (let i = segment.transforms.length - 1; i >= 0; i--) {
    const transform = segment.transforms[i];
    if (transform.kind === 'fit') {
      x = (x + 0.5 - transform.left) * transform.sourceWidth / transform.width - 0.5;
      y = (y + 0.5 - transform.top) * transform.sourceHeight / transform.height - 0.5;
      continue;
    }
    const swap = transform.rotation === 90 || transform.rotation === 270;
    if (transform.flipX) x = (swap ? transform.height : transform.width) - 1 - x;
    if (transform.flipY) y = (swap ? transform.width : transform.height) - 1 - y;
    [x, y] = undoTurn(x, y, transform.width, transform.height, transform.rotation);
    x += transform.left;
    y += transform.top;
  }
  const { rotation, flip, info } = { rotation: sample.rotation, flip: sample.flip, info: segment.info };
  if (flip) x = info.width - 1 - x;
  const swap = rotation === 90 || rotation === 270;
  const squareWidth = swap ? info.height : info.width;
  const squareHeight = swap ? info.width : info.height;
  [x, y] = undoTurn(x, y, squareWidth, squareHeight, rotation);
  return [(x + 0.5) * sample.visibleRect.width / squareWidth - 0.5, (y + 0.5) * sample.visibleRect.height / squareHeight - 0.5];
}

function visibleBounds(segment: VideoSegment): Bounds {
  // Map the part of the edited frame covered by the source. Merging can add black
  // bars, which remain part of the common frame when it is later cropped or rotated.
  let { left, top, right, bottom } = { left: 0, top: 0, right: segment.info.width, bottom: segment.info.height };
  for (const transform of segment.transforms) {
    const { width, height } = transform;
    if (transform.kind === 'fit') {
      const scaleX = width / transform.sourceWidth;
      const scaleY = height / transform.sourceHeight;
      [left, right] = [transform.left + left * scaleX, transform.left + right * scaleX];
      [top, bottom] = [transform.top + top * scaleY, transform.top + bottom * scaleY];
      continue;
    }
    left = Math.max(0, left - transform.left);
    right = Math.min(width, right - transform.left);
    top = Math.max(0, top - transform.top);
    bottom = Math.min(height, bottom - transform.top);
    switch (transform.rotation) {
      case 90: [left, top, right, bottom] = [height - bottom, left, height - top, right]; break;
      case 180: [left, top, right, bottom] = [width - right, height - bottom, width - left, height - top]; break;
      case 270: [left, top, right, bottom] = [top, width - right, bottom, width - left]; break;
    }
    const swap = transform.rotation === 90 || transform.rotation === 270;
    const rotatedWidth = swap ? height : width;
    const rotatedHeight = swap ? width : height;
    if (transform.flipX) [left, right] = [rotatedWidth - right, rotatedWidth - left];
    if (transform.flipY) [top, bottom] = [rotatedHeight - bottom, rotatedHeight - top];
  }
  return { left, top, right, bottom };
}

export function nativeFrameFits(sample: VideoSample, segment: VideoSegment, dimensions: Dimensions) {
  return !segment.transforms.length && !sample.flip && !sample.rotation &&
    sample.visibleRect.width === dimensions.width && sample.visibleRect.height === dimensions.height &&
    sample.displayWidth === dimensions.width && sample.displayHeight === dimensions.height;
}

function bilinear(buffer: Uint8Array, offset: number, row: number, channel: number, dx: number, dy: number) {
  const top = buffer[offset + channel] * (1 - dx) + buffer[offset + channel + 4] * dx;
  const bottom = buffer[offset + channel + row] * (1 - dx) + buffer[offset + channel + row + 4] * dx;
  return top * (1 - dy) + bottom * dy;
}

export async function framePixels(sample: VideoSample, segment: VideoSegment, size: Dimensions, memory: FrameMemory): Promise<ImageData> {
  const { width, height } = size;
  const { width: rawWidth, height: rawHeight } = sample.visibleRect;
  const row = rawWidth * 4;
  const buffer = new Uint8Array(row * rawHeight);
  const frame = sample.toVideoFrame();
  try {
    await frame.copyTo(buffer, { format: 'RGBA', rect: sample.visibleRect, layout: [{ offset: 0, stride: row }] });
  } catch (error) {
    if (frame.format === 'RGBA') await frame.copyTo(buffer, { rect: sample.visibleRect, layout: [{ offset: 0, stride: row }] });
    else throw new Error('This device cannot read the decoded frame pixels. Try another browser or export without a crop or resize.', { cause: error });
  } finally {
    frame.close();
  }
  if (nativeFrameFits(sample, segment, size)) {
    memory(buffer.byteLength);
    return new ImageData(new Uint8ClampedArray(buffer.buffer), width, height);
  }
  const output = new ImageData(width, height);
  memory(buffer.byteLength + output.data.byteLength);
  const scale = Math.min(width / segment.width, height / segment.height);
  const fitWidth = Math.min(width, Math.round(segment.width * scale));
  const fitHeight = Math.min(height, Math.round(segment.height * scale));
  const left = Math.floor((width - fitWidth) / 2);
  const top = Math.floor((height - fitHeight) / 2);
  for (let offset = 3; offset < output.data.length; offset += 4) output.data[offset] = 255;

  // Each crop, flip, and quarter turn is affine. Compose the inverse once per
  // frame and walk the cropped pixels without allocating intermediary rasters.
  const project = (x: number, y: number) => unproject(segment, sample,
    (x + 0.5) * segment.width / fitWidth - 0.5, (y + 0.5) * segment.height / fitHeight - 0.5);
  const [baseX, baseY] = project(0, 0);
  const [columnX, columnY] = project(1, 0);
  const [rowX, rowY] = project(0, 1);
  const bounds = visibleBounds(segment);
  const leftPixel = Math.max(0, Math.ceil(bounds.left * fitWidth / segment.width - 0.5));
  const rightPixel = Math.min(fitWidth, Math.ceil(bounds.right * fitWidth / segment.width - 0.5));
  const topPixel = Math.max(0, Math.ceil(bounds.top * fitHeight / segment.height - 0.5));
  const bottomPixel = Math.min(fitHeight, Math.ceil(bounds.bottom * fitHeight / segment.height - 0.5));
  for (let y = topPixel; y < bottomPixel; y++) {
    for (let x = leftPixel; x < rightPixel; x++) {
      const sx = Math.min(rawWidth - 1, Math.max(0, baseX + y * (rowX - baseX) + x * (columnX - baseX)));
      const sy = Math.min(rawHeight - 1, Math.max(0, baseY + y * (rowY - baseY) + x * (columnY - baseY)));
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      const source = 4 * (iy * rawWidth + ix);
      const dest = 4 * ((top + y) * width + left + x);
      const stride = iy < rawHeight - 1 ? row : 0;
      const dx = sx - ix;
      const dy = sy - iy;
      if (ix === rawWidth - 1 || dx === 0) {
        for (let c = 0; c < 4; c++) output.data[dest + c] = buffer[source + c] * (1 - dy) + buffer[source + stride + c] * dy;
      } else {
        for (let c = 0; c < 4; c++) output.data[dest + c] = bilinear(buffer, source, stride, c, dx, dy);
      }
    }
  }
  return output;
}

class FrameCursor {
  private next?: VideoSample;
  private current?: VideoSample;
  private iterator?: AsyncIterator<VideoSample>;
  private latest = -Infinity;
  private done = false;

  constructor(private sink: VideoSampleSink, private end: number) {}

  async at(time: number) {
    if (time - this.latest > 3 || !this.iterator) {
      await this.close();
      this.current = await this.sink.getSample(time) ?? undefined;
      this.iterator = this.sink.samples(this.current ? this.current.timestamp + 0.000001 : time, this.end);
      this.done = false;
    }
    this.latest = time;
    while (!this.done) {
      if (!this.next) {
        const result = await this.iterator.next();
        this.done = Boolean(result.done);
        this.next = result.done ? undefined : result.value;
      }
      if (!this.next || this.next.timestamp > time + 0.000001 && this.current) break;
      this.current?.close();
      this.current = this.next;
      this.next = undefined;
    }
    if (!this.current) throw new Error('The requested video frame could not be decoded.');
    return this.current;
  }

  async close() {
    this.current?.close();
    this.next?.close();
    this.current = this.next = undefined;
    await this.iterator?.return?.();
    this.iterator = undefined;
  }
}

export function videoImageReader(state: VideoState, size: Dimensions, trackFor: TrackFor, memory: FrameMemory): VideoImageReader {
  const duration = videoDuration(state);
  return {
    ...size, duration,
    async *framesAt(times, width) {
      const height = Math.max(1, Math.round(width * size.height / size.width));
      const dimensions = { width, height };
      const segments = [...state.segments].sort((a, b) => a.at - b.at);
      const active = new Map<VideoSegment, FrameCursor | undefined>();
      let next = 0;
      try {
        for (const requested of times) {
          const time = Math.max(0, Math.min(requested, duration - 0.000001));
          while (next < segments.length && segments[next].at <= time + 0.000001) {
            const segment = segments[next++];
            if (time < segmentEnd(segment)) active.set(segment, undefined);
          }
          let combined: ImageData | undefined;
          let weight = 0;
          for (let [segment, cursor] of active) {
            if (time >= segmentEnd(segment)) {
              await cursor?.close();
              active.delete(segment);
              continue;
            }
            const opacity = fadeAt(segment, time);
            if (opacity <= 0) continue;
            const start = segment.info.start ?? 0;
            if (!cursor) {
              cursor = new FrameCursor(new VideoSampleSink(await trackFor(segment)), start + segment.end);
              active.set(segment, cursor);
            }
            const sourceTime = start + segment.start + (time - segment.at) * segment.speed;
            const sample = await cursor.at(Math.min(start + segment.end - 0.000001, sourceTime));
            const pixels = await framePixels(sample, segment, dimensions, bytes => memory(bytes + (combined?.data.byteLength ?? 0)));
            if (!combined) combined = pixels;
            else {
              const mix = opacity / (opacity + weight);
              for (let i = 0; i < pixels.data.length; i++) {
                combined.data[i] = combined.data[i] * (1 - mix) + pixels.data[i] * mix;
              }
            }
            weight += opacity;
          }
          if (!combined) throw new Error('There is no video frame at this time.');
          yield combined;
        }
      } finally {
        await Promise.all([...active.values()].map(cursor => cursor?.close()));
      }
    },
  };
}

export async function* sourceFrames(segment: VideoSegment, track: InputVideoTrack) {
  const beginning = segment.info.start ?? 0;
  const clipStart = beginning + segment.start;
  const clipEnd = beginning + segment.end;
  const sink = new VideoSampleSink(track);
  // Starting inside a VFR frame keeps the visible portion of that frame.
  const first = await sink.getSample(clipStart + 0.000001);
  const nextTimestamp = first ? first.timestamp + 0.000001 : clipStart;
  if (first) yield first;
  for await (const sample of sink.samples(nextTimestamp, clipEnd)) {
    if (sample.timestamp < clipEnd - 0.000001) yield sample;
    else sample.close();
  }
}
