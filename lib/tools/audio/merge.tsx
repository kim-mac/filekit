import { Combine } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import type { AudioMerge, AudioSource } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { merge, resample } from '../../workers/audio/dsp';
import { AudioNumber } from './fields';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

export const audioMergeTool: ToolDefinition<AudioState, AudioMerge, AudioState, AudioToolContext> = {
  id: 'merge', name: 'Merge', category: 'audio', icon: Combine, actionLabel: false,
  defaultOptions: { crossfade: 0, sources: [], position: 0 },
  parseOptions(value) {
    const input = optionRecord(value);
    if (!Array.isArray(input.sources) || input.sources.some(source => !(source?.file instanceof File) || !Array.isArray(source.commands))) {
      throw new Error('Choose audio files to merge.');
    }
    const sources = input.sources as AudioSource[];
    const position = numberOption(input.position, 0, sources.length);
    if (!Number.isInteger(position)) throw new Error('Choose the order of the audio files.');
    return { crossfade: numberOption(input.crossfade, 0, 10), sources, position };
  },
  async apply(state, { sources, position, crossfade }) {
    const others: AudioState[] = [];
    for (const source of sources) others.push(await state.openSource(source));
    const rate = Math.max(state.stream.sampleRate, ...others.map(source => source.stream.sampleRate));
    const channels = Math.max(state.stream.channels, ...others.map(source => source.stream.channels));
    const streams = others.map(source => source.stream);
    streams.splice(position, 0, state.stream);
    return { ...state, stream: merge(streams.map(stream => resample(stream, rate, channels)), crossfade) };
  },
  OptionsPanel({ value, context, onChange, onApply }) {
    const count = context.otherSources.length + 1;
    return <div className="option-fields">
      <p className="section-note">{count < 2 ? 'Add another audio or video file to merge.' :
        `Join ${count} files in Files order. The result uses the selected file’s name.`}</p>
      <AudioNumber label="Crossfade (seconds)" min={0} max={10} step={.01} value={value.crossfade}
        onChange={crossfade => onChange({ ...value, crossfade })} />
      <Button type="button" disabled={count < 2} onClick={event => {
        if (event.currentTarget.form?.reportValidity()) {
          onApply({ ...value, sources: context.otherSources, position: context.position });
        }
      }}>Merge files</Button>
    </div>;
  },
};
