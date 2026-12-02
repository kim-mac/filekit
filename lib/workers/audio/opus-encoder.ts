import {
  CustomAudioEncoder, EncodedPacket, registerEncoder,
  type AudioCodec, type AudioSample,
} from 'mediabunny';
import { createEncoder, type OpusEncoderHandle, type SampleRate, type ChannelCount } from 'libopus-wasm';

const rates: readonly SampleRate[] = [8000, 12000, 16000, 24000, 48000];
let enabled = false;

class OpusEncoder extends CustomAudioEncoder {
  private encoder!: OpusEncoderHandle;
  private pcm!: Float32Array;
  private header?: EncodedAudioChunkMetadata;
  private lookahead = 0;
  private buffered = 0;
  private sent = 0;
  private start: number | undefined;

  static supports(codec: AudioCodec, config: AudioEncoderConfig) {
    return codec === 'opus' && rates.includes(config.sampleRate as SampleRate)
      && (config.numberOfChannels === 1 || config.numberOfChannels === 2);
  }

  async init() {
    const { sampleRate, numberOfChannels, bitrate, bitrateMode } = this.config;
    this.encoder = await createEncoder({
      sampleRate: sampleRate as SampleRate, channels: numberOfChannels as ChannelCount,
      bitrate, vbr: bitrateMode !== 'constant', frameSize: sampleRate / 50,
    });
    this.pcm = new Float32Array(this.encoder.frameSize * numberOfChannels);
    this.lookahead = this.encoder.getLookahead();

    const description = new Uint8Array(19);
    description.set(new TextEncoder().encode('OpusHead'));
    description[8] = 1;
    description[9] = numberOfChannels;
    const view = new DataView(description.buffer);
    view.setUint16(10, this.lookahead * 48000 / sampleRate, true);
    view.setUint32(12, sampleRate, true);
    this.header = { decoderConfig: { codec: 'opus', sampleRate: 48000, numberOfChannels, description } };
  }

  encode(sample: AudioSample) {
    this.start ??= sample.timestamp;
    const channels = this.config.numberOfChannels;
    const size = this.encoder.frameSize;
    for (let offset = 0; offset < sample.numberOfFrames;) {
      const count = Math.min(size - this.buffered, sample.numberOfFrames - offset);
      sample.copyTo(this.pcm.subarray(this.buffered * channels, (this.buffered + count) * channels), {
        format: 'f32', planeIndex: 0, frameOffset: offset, frameCount: count,
      });
      this.buffered += count;
      offset += count;
      if (this.buffered === size) this.emit(size);
    }
  }

  private emit(duration: number) {
    const rate = this.config.sampleRate;
    const timestamp = this.start! + (this.sent - this.lookahead) / rate;
    const bytes = Uint8Array.from(this.encoder.encodeFloat(this.pcm));
    this.onPacket(new EncodedPacket(bytes, 'key', timestamp, duration / rate), this.header);
    this.sent += this.encoder.frameSize;
    this.buffered = 0;
    this.header = undefined;
  }

  flush() {
    if (this.start === undefined) return;
    // Append enough encoded silence to flush the lookahead. The packet's
    // presentation duration tells the muxer how much end padding to discard.
    let remaining = this.buffered + this.lookahead;
    this.pcm.fill(0, this.buffered * this.config.numberOfChannels);
    while (remaining > 0) {
      const duration = Math.min(remaining, this.encoder.frameSize);
      this.emit(duration);
      this.pcm.fill(0);
      remaining -= duration;
    }
  }

  close() {
    this.encoder?.free();
  }
}

export function enableOpusEncoder() {
  if (enabled) return;
  registerEncoder(OpusEncoder);
  enabled = true;
}
