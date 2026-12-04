import { Scissors } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { AudioTrim } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { trim } from '../../workers/audio/dsp';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

export const audioTrimTool: ToolDefinition<AudioState, AudioTrim, AudioState, AudioToolContext> = {
  id: 'trim', name: 'Trim & cut', category: 'audio', icon: Scissors, actionLabel: false,
  description: 'Keep or remove the selected part of the recording.',
  defaultOptions: { start: 0, end: 0, mode: 'keep', snap: true },
  parseOptions(value) {
    const input = optionRecord(value);
    const start = numberOption(input.start, 0, Number.MAX_SAFE_INTEGER);
    return { start, end: numberOption(input.end, start, Number.MAX_SAFE_INTEGER),
      mode: input.mode === 'remove' ? 'remove' : 'keep', snap: input.snap === true };
  },
  async apply(state, options) {
    const stream = await trim(state.stream, options, fraction => state.reportAnalysis('Finding zero crossings', fraction));
    return { ...state, stream };
  },
  OptionsPanel: lazyEngine('Audio', () => import('./panels').then(panels => ({ default: panels.TrimPanel }))),
};
