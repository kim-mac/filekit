import { useId, useState, type ComponentProps } from 'react';
import { SelectOption } from '../../../components/ui/select';
import { Button } from '../../../components/ui/button';
import { OptionInput } from '../../../components/ui/control-hint';
import { OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { ToolPanelAction } from '../../../components/workspace/tool-panel-action';
import { formatTime, parseTime } from '../../audio/settings';
import type { AudioFade, AudioTrim, AudioVolume } from '../../audio/types';
import type { audioFadeTool, audioSpeedTool, audioVolumeTool } from './effects';
import { AudioCheck, AudioNumber, AudioSelect } from './fields';
import type { audioMergeTool } from './merge';
import { audioOptionTips } from './option-tips';
import type { audioTrimTool } from './trim';

export function FadePanel({ value, onChange }: ComponentProps<typeof audioFadeTool.OptionsPanel>) {
  return <div className="option-fields">
    <AudioNumber tip={audioOptionTips.fade.in} min={0} max={3600} step={.01} value={value.fadeIn}
      onChange={fadeIn => onChange({ ...value, fadeIn })} />
    <AudioNumber tip={audioOptionTips.fade.out} min={0} max={3600} step={.01} value={value.fadeOut}
      onChange={fadeOut => onChange({ ...value, fadeOut })} />
    <AudioSelect tip={audioOptionTips.fade.curve} value={value.curve} onChange={curve => onChange({ ...value, curve: curve as AudioFade['curve'] })}>
      <SelectOption value="linear">Linear</SelectOption><SelectOption value="smooth">Smooth</SelectOption>
    </AudioSelect>
  </div>;
}

export function VolumePanel({ value, onChange }: ComponentProps<typeof audioVolumeTool.OptionsPanel>) {
  return <div className="option-fields">
    <AudioSelect tip={audioOptionTips.volume.mode} value={value.mode}
      onChange={mode => onChange({ ...value, mode: mode as AudioVolume['mode'] })}>
      <SelectOption value="gain">Gain</SelectOption><SelectOption value="peak">Normalize peak</SelectOption><SelectOption value="loudness">Normalize loudness</SelectOption>
    </AudioSelect>
    {value.mode === 'gain' && <AudioNumber key="gain" tip={audioOptionTips.volume.gain} min={-60} max={36} step={.1} value={value.gain}
      onChange={gain => onChange({ ...value, gain })} />}
    {value.mode === 'peak' && <AudioNumber key="peak" tip={audioOptionTips.volume.peak} min={-30} max={0} step={.1} value={value.peak}
      onChange={peak => onChange({ ...value, peak })} />}
    {value.mode === 'loudness' && <AudioSelect tip={audioOptionTips.volume.loudness} value={value.loudness}
      onChange={loudness => onChange({ ...value, loudness: Number(loudness) })}>
      <SelectOption value={-14}>−14 LUFS · Streaming</SelectOption><SelectOption value={-16}>−16 LUFS · Podcasts</SelectOption>
    </AudioSelect>}
  </div>;
}

export function SpeedPanel({ value, onChange }: ComponentProps<typeof audioSpeedTool.OptionsPanel>) {
  return <div className="option-fields">
    <AudioNumber tip={audioOptionTips.speed.speed} min={.5} max={2} step={.01} value={value.speed}
      onChange={speed => onChange({ ...value, speed })} />
    <AudioCheck tip={audioOptionTips.speed.pitch} checked={value.keepPitch} onChange={keepPitch => onChange({ ...value, keepPitch })} />
  </div>;
}

export function MergePanel({ value, context, onChange, onApply }: ComponentProps<typeof audioMergeTool.OptionsPanel>) {
  const count = context.otherSources.length + 1;
  return <div className="option-fields">
    <p className="section-note">{count < 2 ? 'Add another audio or video file to merge.' :
      `Join ${count} files in Files order.`}</p>
    <p className="section-note">Creates a new file. Your originals stay unchanged.</p>
    <AudioNumber tip={audioOptionTips.merge.crossfade} min={0} max={10} step={.01} value={value.crossfade}
      onChange={crossfade => onChange({ ...value, crossfade })} />
    <ToolPanelAction><Button type="button" data-apply-action disabledReason={count < 2 ? 'Add another audio or video file to merge.' : undefined} onClick={event => {
      if (event.currentTarget.form?.reportValidity()) {
        onApply({ ...value, sources: context.otherSources, position: context.position });
      }
    }}>Merge files</Button></ToolPanelAction>
  </div>;
}

function TimeField({ tip, value, duration, step, onChange }: {
  tip: OptionTipText; value: number; duration: number; step: number; onChange: (value: number) => void;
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
    <OptionLabel htmlFor={id} tip={tip} />
    <OptionInput id={id} className="audio-input" inputMode="decimal" value={draft ?? formatTime(value, 6)}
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

export function TrimPanel({ value, context: { duration, selection, onSelection, timelineRate }, onChange, onApply }: ComponentProps<typeof audioTrimTool.OptionsPanel>) {
  const [start, end] = selection;
  const step = 1 / timelineRate;
  const selectionFrames = Math.round(end * timelineRate) - Math.round(start * timelineRate);
  function apply(mode: AudioTrim['mode'], button: HTMLButtonElement) {
    if (!button.form?.reportValidity() || selectionFrames < 1) return;
    onApply({ start, end, mode, snap: value.snap });
  }
  return <div className="option-fields">
    <TimeField tip={audioOptionTips.trim.start} value={start} duration={duration} step={step}
      onChange={time => onSelection([time, Math.max(time, end)])} />
    <TimeField tip={audioOptionTips.trim.end} value={end} duration={duration} step={step}
      onChange={time => onSelection([Math.min(start, time), time])} />
    <AudioCheck tip={audioOptionTips.trim.snap} checked={value.snap} onChange={snap => onChange({ ...value, snap })} />
    <p className="section-note">Drag on the waveform to select a region. Arrow keys move a focused time by one sample.</p>
    <ToolPanelAction><Button type="button" data-apply-action disabledReason={selectionFrames < 1 ? 'Select part of the waveform first.' : undefined}
      onClick={event => apply('keep', event.currentTarget)}>Keep selection</Button>
    <Button type="button" data-apply-action variant="outline" data-tone="danger" disabledReason={selectionFrames < 1 || selectionFrames >= Math.round(duration * timelineRate)
      ? 'Select a portion to remove and leave some audio outside the selection.' : undefined}
      onClick={event => apply('remove', event.currentTarget)}>Remove selection</Button></ToolPanelAction>
  </div>;
}
