import type { AudioChunk, AudioStream } from '../../audio/types';

export const blockFrames = 4096;

export function allocateChannels(channels: number, frames: number): AudioChunk {
  return Array.from({ length: channels }, () => new Float32Array(frames));
}

/** Reads (or skips) a precise number of frames while retaining one decoded input block. */
export class PcmReader {
  private readonly iterator: AsyncIterator<AudioChunk>;
  private chunk?: AudioChunk;
  private offset = 0;

  constructor(stream: AudioStream) {
    this.iterator = stream.chunks()[Symbol.asyncIterator]();
  }

  async read(frames: number, target?: AudioChunk, start = 0) {
    let written = 0;
    while (written < frames) {
      if (!this.chunk || this.offset === this.chunk[0].length) {
        const result = await this.iterator.next();
        if (result.done) throw new Error('The file ended before its reported audio duration.');
        this.chunk = result.value;
        this.offset = 0;
      }
      const count = Math.min(frames - written, this.chunk[0].length - this.offset);
      if (target) {
        for (let channel = 0; channel < target.length; channel++) {
          target[channel].set(this.chunk[channel].subarray(this.offset, this.offset + count), start + written);
        }
      }
      this.offset += count;
      written += count;
    }
  }

  async close() {
    await this.iterator.return?.();
  }
}

/** A moving look-ahead window. All callers request monotonically increasing frame bounds. */
export class PcmWindow {
  readonly channels: AudioChunk;
  private readonly reader: PcmReader;
  private start = 0;
  private end = 0;

  constructor(stream: AudioStream, capacity: number) {
    this.reader = new PcmReader(stream);
    this.channels = allocateChannels(stream.channels, capacity);
  }

  async move(start: number, end: number) {
    const overlap = Math.max(0, this.end - start);
    if (overlap) {
      for (const samples of this.channels) samples.copyWithin(0, start - this.start, this.end - this.start);
    } else if (start > this.end) {
      await this.reader.read(start - this.end);
    }
    await this.reader.read(end - start - overlap, this.channels, overlap);
    this.start = start;
    this.end = end;
  }

  close() {
    return this.reader.close();
  }
}
