import { Combine } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { AudioMerge, AudioSource } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { merge, resample } from '../../workers/audio/dsp';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

export const audioMergeTool: ToolDefinition<AudioState, AudioMerge, AudioState, AudioToolContext> = {
  id: 'merge', name: 'Merge', category: 'audio', icon: Combine, actionLabel: false,
  description: 'Join the recordings in the order shown in Files.',
  defaultOptions: { crossfade: 0, sources: [], position: 0 },
  parseOptions(value) {
    const input = optionRecord(value);
    if (!Array.isArray(input.sources) || input.sources.some(source => !(source?.file instanceof File) || !Array.isArray(source.commands))) {
      throw new Error('Choose audio files to merge.');
    }
    const sources = input.sources as AudioSource[];
    const position = numberOption(input.position, 0, sources.length);
    if (!Number.isInteger(position)) throw new Error('Choose the order of the audio files.');
    const primaryCommands = Array.isArray(input.primaryCommands) ? input.primaryCommands as AudioMerge['primaryCommands'] : undefined;
    return { crossfade: numberOption(input.crossfade, 0, 10), sources, position, primaryCommands };
  },
  async apply(state, { sources, position, crossfade, primaryCommands }) {
    // Older merge commands already run after the primary file's edits.
    if (primaryCommands?.length) {
      const { audioTools } = await import('./index');
      state = await audioTools.replay(state, primaryCommands);
    }
    const others: AudioState[] = [];
    for (const source of sources) others.push(await state.openSource(source));
    const rate = Math.max(state.stream.sampleRate, ...others.map(source => source.stream.sampleRate));
    const channels = Math.max(state.stream.channels, ...others.map(source => source.stream.channels));
    const streams = others.map(source => source.stream);
    streams.splice(position, 0, state.stream);
    return { ...state, stream: merge(streams.map(stream => resample(stream, rate, channels)), crossfade) };
  },
  OptionsPanel: lazyEngine('Audio', () => import('./panels').then(panels => ({ default: panels.MergePanel }))),
};
