import { AudioSample, CustomAudioDecoder, registerDecoder, type AudioCodec, type EncodedPacket } from 'mediabunny';
import type { DecoderModule } from '../../../vendor/audio/decoder.mjs';

const codecs: Partial<Record<AudioCodec, string>> = {
  aac: 'aac', mp3: 'mp3float', flac: 'flac', opus: 'opus', vorbis: 'vorbis',
};
const enabled = new Set<AudioCodec>();
let module: Promise<DecoderModule> | undefined;

class SoftwareDecoder extends CustomAudioDecoder {
  private wasm!: DecoderModule;
  private handle = 0;
  private packet = 0;
  private packetCapacity = 0;
  private pcm = 0;
  private pcmCapacity = 0;
  private nextTimestamp = 0;

  static supports(codec: AudioCodec) {
    return enabled.has(codec);
  }

  async init() {
    this.wasm = await (module ??= import('../../../vendor/audio/decoder.mjs')
      .then(({ default: initialize }) => initialize())
      .catch(error => {
        module = undefined;
        throw error;
      }));
    const { description, sampleRate, numberOfChannels } = this.config;
    const data = description
      ? ArrayBuffer.isView(description) ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
        : new Uint8Array(description)
      : new Uint8Array(0);
    const pointer = data.length ? this.wasm._malloc(data.length) : 0;
    if (data.length && !pointer) throw new Error('Audio decoder allocation failed.');
    try {
      if (pointer) this.wasm.HEAPU8.set(data, pointer);
      const open = this.wasm.cwrap('decoder_open', 'number', ['string', 'number', 'number', 'number', 'number']);
      this.handle = open(codecs[this.codec]!, pointer, data.length, sampleRate, numberOfChannels);
      if (!this.handle) throw new Error(`The ${this.codec.toUpperCase()} decoder could not read this track's configuration.`);
    } finally {
      if (pointer) this.wasm._free(pointer);
    }
  }

  decode(packet: EncodedPacket) {
    if (!this.handle) throw new Error('The audio decoder could not be initialized.');
    const size = packet.data.byteLength;
    if (!size || size > 16 * 2 ** 20) throw new Error('This file contains an invalid audio packet.');
    if (size > this.packetCapacity) {
      const next = this.wasm._malloc(size);
      if (!next) throw new Error('Audio decoder allocation failed.');
      if (this.packet) this.wasm._free(this.packet);
      this.packet = next;
      this.packetCapacity = size;
    }
    this.wasm.HEAPU8.set(packet.data, this.packet);
    this.send(this.packet, size, packet.timestamp);
  }

  private send(pointer: number, size: number, timestamp: number) {
    const result = this.wasm._decoder_send(this.handle, pointer, size, Math.round(timestamp * 1e6));
    if (result < 0) throw new Error('An audio packet could not be decoded. The file may be damaged.');
    while (true) {
      const frames = this.wasm._decoder_receive(this.handle);
      if (frames < 0) throw new Error('An audio packet could not be decoded. The file may be damaged.');
      if (!frames) return;
      const sampleRate = this.wasm._decoder_rate(this.handle);
      const numberOfChannels = this.wasm._decoder_channels(this.handle);
      const microseconds = this.wasm._decoder_timestamp(this.handle);
      const timestamp = Number.isSafeInteger(microseconds) ? microseconds / 1e6 : this.nextTimestamp;
      this.nextTimestamp = timestamp + frames / sampleRate;
      const count = frames * numberOfChannels;
      if (count > this.pcmCapacity) {
        const next = this.wasm._malloc(count * Float32Array.BYTES_PER_ELEMENT);
        if (!next) throw new Error('Audio decoder allocation failed.');
        if (this.pcm) this.wasm._free(this.pcm);
        this.pcm = next;
        this.pcmCapacity = count;
      }
      if (this.wasm._decoder_copy(this.handle, this.pcm) < 0) throw new Error('Unsupported decoded audio sample format.');
      const offset = this.pcm / Float32Array.BYTES_PER_ELEMENT;
      const data = this.wasm.HEAPF32.slice(offset, offset + count);
      this.onSample(new AudioSample({ data, format: 'f32-planar', numberOfChannels, sampleRate, timestamp }));
    }
  }

  flush() {
    if (this.handle) this.send(0, 0, this.nextTimestamp);
  }

  close() {
    if (!this.wasm) return;
    if (this.handle) this.wasm._decoder_close(this.handle);
    if (this.packet) this.wasm._free(this.packet);
    if (this.pcm) this.wasm._free(this.pcm);
    this.handle = this.packet = this.pcm = 0;
  }
}

export function enableAudioDecoder(codec: AudioCodec) {
  if (!codecs[codec]) return false;
  if (!enabled.size) registerDecoder(SoftwareDecoder);
  enabled.add(codec);
  return true;
}
