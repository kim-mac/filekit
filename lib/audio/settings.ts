import type { AudioConvert, AudioFormat, AudioInfo } from './types';

export const oggOpusMime = 'audio/ogg; codecs=opus';

export const audioFormats = {
  mp3: 'MP3',
  wav: 'WAV',
  m4a: 'AAC (M4A)',
  ogg: 'Opus (OGG)',
  opus: 'Opus (.opus)',
  webm: 'Opus (WebM)',
  flac: 'FLAC',
} satisfies Record<AudioFormat, string>;

export const defaultAudioConvert: AudioConvert = {
  format: 'original', bitrate: 192, bitrateMode: 'constant', sampleRate: 0, channels: 0, keepMetadata: false,
};

const standardRates = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
const aacRates = [7350, ...standardRates, 64000, 88200, 96000];
const flacRates = [8000, 16000, 22050, 24000, 32000, 44100, 48000, 88200, 96000, 176400, 192000];
export const sampleRates = [...new Set([...aacRates, ...flacRates])];

export function outputFormat(requested: AudioConvert['format'], original: AudioFormat | undefined): AudioFormat {
  return requested === 'original' ? original ?? 'wav' : requested;
}

export function isOggOpus(format: AudioConvert['format'] | undefined) {
  return format === 'ogg' || format === 'opus';
}

export function canCopyOggOpus(output: AudioConvert, info: AudioInfo, edited: boolean) {
  return isOggOpus(info.originalFormat) && isOggOpus(output.format) && output.format !== info.originalFormat &&
    !edited && !output.reencode && !output.sampleRate && !output.channels && output.bitrate === defaultAudioConvert.bitrate &&
    output.bitrateMode === defaultAudioConvert.bitrateMode && (output.keepMetadata || info.hasMetadata === false);
}

export function formatRate(format: AudioFormat, preferred: number) {
  const rates = format === 'mp3' ? standardRates : format === 'm4a' ? aacRates : format === 'flac' ? flacRates
    : isOggOpus(format) || format === 'webm' ? [48000] : undefined;
  return rates?.reduce((best, candidate) =>
    Math.abs(candidate - preferred) < Math.abs(best - preferred) ? candidate : best, rates[0]) ?? preferred;
}

export function formatChannels(format: AudioFormat, preferred: number) {
  return format === 'wav' || format === 'flac' ? Math.min(preferred, 8) : Math.min(preferred, 2);
}

export function supportsVariableBitrate(format: AudioFormat) {
  return format === 'mp3' || isOggOpus(format) || format === 'webm';
}

export function formatBitrate(format: AudioFormat, rate: number, bitrate: number, channels: number) {
  if (format === 'mp3' && rate < 32000) return Math.min(160, bitrate);
  if (format === 'm4a') return Math.min(bitrate, Math.floor(rate * channels * .006));
  return bitrate;
}

export function estimateAudioBytes(format: AudioFormat, duration: number, rate: number, channels: number, kbps: number) {
  const pcm = duration * rate * channels * 2;
  if (format === 'wav') return Math.round(pcm) + 44;
  if (format === 'flac') return Math.round(pcm * .65);
  return Math.round(duration * kbps * 125);
}

export function formatTime(seconds: number, digits = 3) {
  const scale = 10 ** digits;
  const units = Math.round(Math.max(0, seconds) * scale);
  const hours = Math.floor(units / (3600 * scale));
  const minutes = Math.floor(units / (60 * scale)) % 60;
  const rest = (units % (60 * scale) / scale).toFixed(digits).padStart(digits ? 3 + digits : 2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function parseTime(text: string) {
  const parts = text.trim().split(':');
  if (!/^\d+(?:\.\d+)?$/.test(parts.at(-1) ?? '') || parts.length > 3 ||
    parts.slice(0, -1).some(part => !/^\d+$/.test(part))) return;
  const values = parts.map(Number);
  if (values.slice(1).some(part => part >= 60)) return;
  const seconds = values.reduce((total, part) => total * 60 + part, 0);
  if (Number.isFinite(seconds)) return seconds;
}

export function formatAudioSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}
