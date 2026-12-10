import { describe, expect, it } from 'vitest';
import { audioFormats, defaultAudioConvert, estimateAudioBytes, formatBitrate, formatRate, formatTime, outputFormat, parseTime, supportsVariableBitrate } from '../../lib/audio/settings';
import { parseAudioConvert } from '../../lib/tools/audio/convert';

describe('audio settings', () => {
  it('round trips editor timestamps and accepts plain seconds', () => {
    expect(formatTime(3661.002)).toBe('1:01:01.002');
    expect(parseTime('1:01:01.002')).toBe(3661.002);
    expect(parseTime('1:28.125')).toBe(88.125);
    expect(parseTime('12.001')).toBe(12.001);
    expect(parseTime('0:92')).toBeUndefined();
    expect(parseTime('-1')).toBeUndefined();
  });

  it('keeps an encodable original format or falls back to WAV', () => {
    expect(outputFormat('original', 'webm')).toBe('webm');
    expect(outputFormat('original', undefined)).toBe('wav');
    expect(outputFormat('mp3', 'wav')).toBe('mp3');
  });

  it('estimates the size of PCM and bitrate-based output', () => {
    expect(estimateAudioBytes('wav', 2, 44100, 2, 192)).toBe(352844);
    expect(estimateAudioBytes('mp3', 60, 48000, 2, 192)).toBe(1440000);
  });

  it('uses rates and bitrate limits supported by the software encoders', () => {
    expect(formatRate('flac', 11025)).toBe(8000);
    expect(formatRate('m4a', 96000)).toBe(96000);
    expect(formatRate('ogg', 24000)).toBe(48000);
    expect(formatBitrate('m4a', 8000, 192, 1)).toBe(48);
    expect(formatBitrate('m4a', 48000, 320, 2)).toBe(320);
  });

  it('offers .opus with the same encoder settings as Ogg Opus', () => {
    expect(audioFormats.opus).toBe('Opus (.opus)');
    expect(parseAudioConvert({ ...defaultAudioConvert, format: 'opus' }).format).toBe('opus');
    expect(formatRate('opus', 44100)).toBe(48000);
    expect(supportsVariableBitrate('opus')).toBe(true);
    expect(outputFormat('original', 'opus')).toBe('opus');
  });
});
