import { Quality, canEncodeVideo, type VideoCodec, type QuantitativeQualityOptions } from 'mediabunny';
import type { VideoState } from '../../video/model';
import type { VideoSettings } from '../../video/types';

type Preset = VideoSettings['quality'];

// AVC/HEVC use 0–51, VP9 and AV1 use 0–255. Lower means more detail.
const quantizers: Partial<Record<VideoCodec, Record<Preset, number>>> = {
  avc: { small: 30, balanced: 23, high: 18 },
  hevc: { small: 32, balanced: 25, high: 20 },
  vp9: { small: 156, balanced: 116, high: 84 },
  av1: { small: 148, balanced: 108, high: 80 },
};

export function rateControls(codec: VideoCodec, preset: Preset, state: VideoState, cap: number): QuantitativeQualityOptions[] {
  if (state.targetMB) return [{ bitrate: cap, bitrateMode: 'constant' }, { bitrate: cap, bitrateMode: 'variable' }];

  // WebCodecs VBR takes an average, not a hard maximum. Use the busiest source
  // as a complexity hint with headroom for transcoding, bounded by the preset.
  let sourceRate = 0;
  for (const { info, speed } of state.segments) {
    sourceRate = Math.max(sourceRate, info.bitrate * speed);
  }
  const headroom = { small: 1.5, balanced: 2.5, high: 4 }[preset];
  const bitrate = sourceRate > 0 ? Math.min(cap, Math.max(100_000, Math.round(sourceRate * headroom))) : cap;
  const quantizer = quantizers[codec]?.[preset];
  return [
    ...quantizer === undefined ? [] : [{ quantizer }],
    { bitrate, bitrateMode: 'variable' },
    { bitrate, bitrateMode: 'constant' },
  ];
}

// Some hardware accepts quantizer mode but ignores per-frame QP. Compare
// identical synthetic keyframes before trusting it with a real export.
const profiles: Partial<Record<VideoCodec, string>> = {
  avc: 'avc1.640028', hevc: 'hvc1.1.6.L93.B0', vp9: 'vp09.00.40.08', av1: 'av01.0.08M.08',
};
const probes = new Map<VideoCodec, Promise<boolean>>();

function honorsQuantizer(codec: VideoCodec) {
  if (!probes.has(codec)) probes.set(codec, probeQuantizer(codec).catch(() => false));
  return probes.get(codec)!;
}

async function probeQuantizer(codec: VideoCodec) {
  const profile = profiles[codec];
  if (!profile) return false;
  const width = 320, height = 180;
  const config = { codec: profile, width, height, framerate: 30, latencyMode: 'quality', bitrateMode: 'quantizer' } as const;
  const support = await VideoEncoder.isConfigSupported(config);
  if (!support.supported || support.config?.bitrateMode !== config.bitrateMode) return false;
  const data = new Uint8Array(width * height * 1.5);
  for (let i = 0; i < width * height; i++) data[i] = i * 71 % 251;
  const sizes: number[] = [];
  const encoder = new VideoEncoder({ output: chunk => sizes.push(chunk.byteLength), error: () => {} });
  try {
    encoder.configure(config);
    for (const quantizer of codec === 'avc' || codec === 'hevc' ? [12, 46] : [48, 184]) {
      const frame = new VideoFrame(data, { format: 'I420', codedWidth: width, codedHeight: height, timestamp: sizes.length * 33333 });
      try {
        encoder.encode(frame, { keyFrame: true, [codec]: { quantizer } });
      } finally {
        frame.close();
      }
      await encoder.flush();
    }
    return sizes.length === 2 && sizes[1] < sizes[0] * 0.9;
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

export function isEncoderFailure(error: unknown) {
  return error instanceof Error && (['EncodingError', 'NotSupportedError', 'OperationError'].includes(error.name) ||
    /encoder|encoding config|codec.*support/i.test(error.message));
}

export async function* supportedControls(codec: VideoCodec, preset: Preset, state: VideoState, cap: number,
  size: { width: number; height: number }, fps: number) {
  const probe = { width: size.width, height: size.height, frameRate: fps, latencyMode: 'quality' as const };
  for (const control of rateControls(codec, preset, state, cap)) {
    if (control.quantizer !== undefined && !await honorsQuantizer(codec)) continue;
    const quality = new Quality(control);
    if (await canEncodeVideo(codec, { ...probe, quality }).catch(() => false)) yield { quality, control, probe };
  }
}
