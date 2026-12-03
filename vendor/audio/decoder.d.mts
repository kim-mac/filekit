export interface DecoderModule {
  HEAPU8: Uint8Array;
  HEAPF32: Float32Array;
  _malloc(size: number): number;
  _free(pointer: number): void;
  _decoder_close(decoder: number): void;
  _decoder_send(decoder: number, pointer: number, length: number, microseconds: number): number;
  _decoder_receive(decoder: number): number;
  _decoder_channels(decoder: number): number;
  _decoder_rate(decoder: number): number;
  _decoder_timestamp(decoder: number): number;
  _decoder_copy(decoder: number, pointer: number): number;
  cwrap(name: 'decoder_open', returnType: 'number', arguments: ['string', 'number', 'number', 'number', 'number']):
    (name: string, pointer: number, length: number, rate: number, channels: number) => number;
}

export default function createDecoderModule(): Promise<DecoderModule>;
