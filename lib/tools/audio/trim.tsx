import { Scissors } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { formatTime, parseTime } from '../../audio/settings';
import type { AudioTrim } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { trim } from '../../workers/audio/dsp';
import { AudioCheck } from './fields';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

function TimeField({ label, value, duration, step, onChange }: {
  label: string; value: number; duration: number; step: number; onChange: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  function commit() {
    if (draft === undefined) return;
    const time = parseTime(draft);
    if (time === undefined || time > duration) {
      setInvalid(true);
      return;
    }
    setDraft(undefined);
    setInvalid(false);
  }
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <input id={id} className="audio-input" inputMode="decimal" value={draft ?? formatTime(value, 6)}
      aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined}
      onChange={event => {
        const text = event.target.value;
        const time = parseTime(text);
        setDraft(text);
        setInvalid(false);
        if (time !== undefined && time <= duration) onChange(time);
        event.target.setCustomValidity(time === undefined || time > duration ? 'Enter a timestamp within the audio duration.' : '');
      }}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === 'Enter') { event.preventDefault(); commit(); }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const direction = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1;
        const next = Math.max(0, Math.min(duration, value + direction * step * (event.shiftKey ? 10 : 1)));
        setDraft(undefined);
        setInvalid(false);
        event.currentTarget.setCustomValidity('');
        onChange(next);
      }} />
    {invalid && <p className="file-error" id={`${id}-error`}>Enter a time between 0 and {formatTime(duration)}.</p>}
  </div>;
}

export const audioTrimTool: ToolDefinition<AudioState, AudioTrim, AudioState, AudioToolContext> = {
  id: 'trim', name: 'Trim & cut', category: 'audio', icon: Scissors, actionLabel: false,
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
  OptionsPanel({ value, context: { duration, selection, onSelection, timelineRate }, onChange, onApply }) {
    const [start, end] = selection;
    const step = 1 / timelineRate;
    const selectionFrames = Math.round(end * timelineRate) - Math.round(start * timelineRate);
    function apply(mode: AudioTrim['mode'], button: HTMLButtonElement) {
      if (!button.form?.reportValidity() || selectionFrames < 1) return;
      onApply({ start, end, mode, snap: value.snap });
    }
    return <div className="option-fields">
      <TimeField label="Start time" value={start} duration={duration} step={step}
        onChange={time => onSelection([time, Math.max(time, end)])} />
      <TimeField label="End time" value={end} duration={duration} step={step}
        onChange={time => onSelection([Math.min(start, time), time])} />
      <AudioCheck label="Snap to zero crossings" checked={value.snap} onChange={snap => onChange({ ...value, snap })} />
      <p className="section-note">Drag on the waveform to select a region. Arrow keys move a focused time by one sample.</p>
      <Button type="button" disabled={selectionFrames < 1} onClick={event => apply('keep', event.currentTarget)}>Keep selection</Button>
      <Button type="button" variant="outline" disabled={selectionFrames < 1 || selectionFrames >= Math.round(duration * timelineRate)}
        onClick={event => apply('remove', event.currentTarget)}>Remove selection</Button>
    </div>;
  },
};
