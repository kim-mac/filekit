import { convertDescription } from '../convert';
import { Repeat2 } from 'lucide-react';
import { audioFormats, defaultAudioConvert } from '../../audio/settings';
import type { AudioConvert } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

export function parseAudioConvert(value: unknown): AudioConvert {
  const input = optionRecord(value);
  const format = input.format as AudioConvert['format'];
  if (format !== 'original' && !Object.hasOwn(audioFormats, format)) throw new Error('Choose an audio format.');
  return {
    format,
    bitrate: numberOption(input.bitrate, 32, 320),
    bitrateMode: input.bitrateMode === 'variable' ? 'variable' : 'constant',
    sampleRate: numberOption(input.sampleRate, 0, 192000),
    channels: numberOption(input.channels, 0, 2) as AudioConvert['channels'],
    keepMetadata: input.keepMetadata === true,
    ...(input.reencode === true ? { reencode: true } : {}),
  };
}

// Existing edit histories can still replay conversion commands.
export const audioConvertTool: ToolDefinition<AudioState, AudioConvert, AudioState, AudioToolContext> = {
  id: 'convert', name: 'Convert', description: convertDescription, category: 'audio', icon: Repeat2, defaultOptions: defaultAudioConvert,
  parseOptions: parseAudioConvert,
  async apply(state, options) { return { ...state, convert: options }; },
  actionLabel: false,
  OptionsPanel: ({ context }) => context.convertPanel,
};
