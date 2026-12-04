'use client';

import { X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '../../../components/ui/button';
import { DisabledOptions, OptionInput } from '../../../components/ui/control-hint';
import { Select } from '../../../components/ui/select';
import { Notice } from '../../../components/ui/notice';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { formatAudioSize, formatTime } from '../../audio/settings';
import { hasAudio, videoEstimate, videoQualities, videoResolutions, videoSettings, type AudioOptions, type CropOptions, type ResizeOptions, type SpeedOptions, type TrimOptions } from '../../video/model';
import type { VideoImageJob } from '../../video/types';
import type { MergeOptions, VideoToolContext } from './index';
import { videoOptionTips as tips } from './option-tips';

interface PanelProps<T> {
  value: T;
  context: VideoToolContext;
  onChange: (value: T) => void;
  onApply: (value: T) => void;
}

export function VideoSelect<T extends string | number>({ tip, value, onChange, options }: {
  tip: OptionTipText; value: T; onChange: (value: T) => void; options: readonly (readonly [T, ReactNode])[];
}) {
  const id = useId();
  return <div className="field">
    <OptionLabel tip={tip} htmlFor={id} />
    <Select id={id} value={value} onChange={event => {
        const choice = options.find(([key]) => String(key) === event.target.value);
        if (choice) onChange(choice[0]);
    }}>{options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</Select>
  </div>;
}

function NumberField({ tip, value, onChange, min, max, step = 1, disabledReason }: {
  tip: OptionTipText; value: number; onChange: (value: number) => void; min: number; max: number; step?: number; disabledReason?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  return <DisabledOptions reason={disabledReason}><div className="field">
    <OptionLabel tip={tip} htmlFor={id} />
    <OptionInput className="text-input w-full" id={id} type="number" min={min} max={max} step={step} required
      value={draft ?? value} onBlur={() => setDraft(undefined)}
      onChange={event => {
        setDraft(event.target.value);
        if (event.target.validity.valid) onChange(event.target.valueAsNumber);
      }} />
  </div></DisabledOptions>;
}

function Check({ tip, checked, onChange }: {
  tip: OptionTipText; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return <OptionCheckbox tip={tip} checked={checked} onChange={event => onChange(event.target.checked)} />;
}

export const resolutionOptions = videoResolutions.map(value => [value, ({ 0: 'Keep', 2160: '4K', 1080: '1080p', 720: '720p', 480: '480p' })[value]] as const);
export const qualityOptions = videoQualities.map(value => [value, value[0].toUpperCase() + value.slice(1)] as const);

export function TrimPanel({ value, context, onChange, onApply }: PanelProps<TrimOptions>) {
  const [start, end] = context.selection;
  const hasSelection = end > start;
  const canTrim = value.ranges.length > 0 || hasSelection;
  return <div className="option-fields">
    <VideoSelect tip={tips.trimAction} value={value.action} onChange={action => onChange({ ...value, action })}
      options={[[ 'keep', 'Keep selection'], ['remove', 'Remove selection']]} />
    <VideoSelect tip={tips.trimMode} value={value.mode} onChange={mode => onChange({ ...value, mode })}
      options={[[ 'fast', 'Fast trim (no quality loss)'], ['exact', 'Exact trim (re-encode)']]} />
    <div className="field">
      <OptionLabel tip={tips.trimRanges} />
      <span className="section-note">{formatTime(start)} – {formatTime(end)}</span>
      {value.ranges.length > 0 && <ul className="grid gap-1">
        {value.ranges.map(([a, b], index) => <li className="flex items-center justify-between gap-1" key={index}>
          <span>{formatTime(a)} – {formatTime(b)}</span>
          <Button type="button" variant="ghost" size="icon-sm" data-tone="danger" aria-label={`Remove cut segment ${index + 1}`}
            title={`Remove cut segment ${index + 1}`} onClick={() => onChange({ ...value, ranges: value.ranges.filter((_, i) => i !== index) })}><X aria-hidden /></Button>
        </li>)}
      </ul>}
      <Button type="button" variant="outline" disabledReason={!hasSelection ? 'Select a range on the timeline first.' :
        value.ranges.length >= 128 ? 'Remove a segment before adding another.' : undefined}
        onClick={() => onChange({ ...value, ranges: [...value.ranges, [start, end]] })}>Add selection</Button>
    </div>
    {value.mode === 'fast' && !context.state.fast && <Notice variant="warning" announce={false}>Other edits already require re-encoding.</Notice>}
    <Button type="button" data-apply-action disabledReason={!canTrim ? 'Select a range on the timeline first.' : undefined}
      onClick={() => onApply({ ...value, ranges: value.ranges.length ? value.ranges : [context.selection] })}>Apply trim</Button>
  </div>;
}

export function CropPanel({ value, onChange }: PanelProps<CropOptions>) {
  return <div className="option-fields">
    <VideoSelect tip={tips.cropPreset} value={value.preset} onChange={preset => onChange({ ...value, preset })}
      options={[[ 'free', 'Free crop'], ['16:9', '16:9 Landscape'], ['9:16', '9:16 Portrait'], ['1:1', '1:1 Square'], ['4:5', '4:5 Feed']]} />
    <DisabledOptions reason={value.preset !== 'free' ? 'Choose Free crop to enter custom edges.' : undefined}>
    <div className="grid grid-cols-2 gap-2">
      {(['left', 'top', 'width', 'height'] as const).map(key => <NumberField key={key}
        tip={{ left: tips.cropLeft, top: tips.cropTop, width: tips.cropWidth, height: tips.cropHeight }[key]}
        min={key === 'width' || key === 'height' ? 1 : 0} max={100} value={value[key]}
        onChange={number => onChange({ ...value, [key]: number })} />)}
    </div></DisabledOptions>
    <VideoSelect tip={tips.rotation} value={value.rotation} onChange={rotation => onChange({ ...value, rotation })}
      options={[[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']]} />
    <Check tip={tips.flipX} checked={value.flipX} onChange={flipX => onChange({ ...value, flipX })} />
    <Check tip={tips.flipY} checked={value.flipY} onChange={flipY => onChange({ ...value, flipY })} />
  </div>;
}

export function ResizePanel({ value, context, onChange }: PanelProps<ResizeOptions>) {
  const state = { ...context.state, resize: value, targetMB: value.targetMB, job: undefined };
  return <div className="option-fields">
    <VideoSelect tip={tips.resolution} value={value.resolution} onChange={resolution => onChange({ ...value, resolution })}
      options={resolutionOptions} />
    <VideoSelect tip={tips.quality} value={value.quality} onChange={quality => onChange({ ...value, quality })}
      options={qualityOptions} />
    <NumberField tip={tips.targetSize} value={value.targetMB} min={0} max={100000} step={0.1}
      onChange={targetMB => onChange({ ...value, targetMB })} />
    {state.segments.length > 0 && <p className="section-note">Estimated size {formatAudioSize(videoEstimate(state, videoSettings(state)))}</p>}
  </div>;
}

export function AudioPanel({ value, context, onChange }: PanelProps<AudioOptions>) {
  const id = useId();
  return <div className="option-fields">
    <Check tip={tips.mute} checked={value.mute} onChange={mute => onChange({ ...value, mute })} />
    <NumberField tip={tips.gain} value={value.gain} min={0} max={400}
      onChange={gain => onChange({ ...value, gain })} />
    <Check tip={tips.normalize} checked={value.normalize} onChange={normalize => onChange({ ...value, normalize })} />
    <div className="field">
      <OptionLabel tip={tips.replacement} htmlFor={id} />
      <OptionInput id={id} type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm"
        className="block w-full min-w-0 text-sm"
        onChange={event => {
          const replacement = event.currentTarget.files?.[0];
          if (replacement) onChange({ ...value, replacement, mute: false });
          event.currentTarget.value = '';
        }} />
      {value.replacement && <Button type="button" variant="outline" onClick={() => onChange({ ...value, replacement: undefined })}>
        Clear replacement
      </Button>}
      {value.replacement && <span className="break-all section-note">{value.replacement.name}</span>}
    </div>
    <VideoSelect tip={tips.extract} value={value.extract} onChange={extract => onChange({ ...value, extract, mute: extract !== 'off' ? false : value.mute })}
      options={[[ 'off', 'Keep audio in video'], ['mp3', 'MP3'], ['m4a', 'M4A'], ['wav', 'WAV']]} />
    {context.state.segments.length > 0 && !hasAudio(context.state) && !value.replacement &&
      <Notice announce={false}>No audible track is available on this timeline. You can add a replacement.</Notice>}
  </div>;
}

export function SpeedPanel({ value, context, onChange }: PanelProps<SpeedOptions>) {
  const muted = context.state.segments.some(segment => segment.speed * value.rate < 0.5 || segment.speed * value.rate > 2);
  return <div className="option-fields">
    <NumberField tip={tips.speed} value={value.rate} min={0.25} max={4} step={0.05} onChange={rate => onChange({ ...value, rate })} />
    <Check tip={tips.pitch} checked={value.keepPitch} onChange={keepPitch => onChange({ ...value, keepPitch })} />
    {muted && <Notice variant="warning" announce={false}>Audio is muted in portions below 0.5× or above 2×.</Notice>}
  </div>;
}

export type AnimationOptions = Omit<Extract<VideoImageJob, { kind: 'animation' }>, 'kind'>;
export type FrameOptions = Omit<Extract<VideoImageJob, { kind: 'frames' }>, 'kind'>;

export function AnimationPanel({ value, context, onChange, onApply }: PanelProps<AnimationOptions>) {
  const [start, end] = context.selection;
  const next = { ...value, start, end };
  const estimate = end > start ? videoEstimate({ ...context.state, job: { kind: 'animation', ...next } }, videoSettings(context.state)) : undefined;
  return <div className="option-fields">
    <VideoSelect tip={tips.animationFormat} value={value.format} onChange={format => onChange({ ...value, format })}
      options={[[ 'gif', 'GIF'], ['webp', 'WebP']]} />
    <div className="field"><OptionLabel tip={tips.animationRange} /><span>{formatTime(start)} – {formatTime(end)}</span></div>
    <NumberField tip={tips.animationFps} value={value.fps} min={1} max={30} onChange={fps => onChange({ ...value, fps })} />
    <NumberField tip={tips.animationWidth} value={value.width} min={16} max={1920} onChange={width => onChange({ ...value, width })} />
    <Check tip={tips.animationLoop} checked={value.loop} onChange={loop => onChange({ ...value, loop })} />
    {estimate !== undefined && <p className="section-note">Estimated size {formatAudioSize(estimate)}</p>}
    <Button type="button" data-apply-action disabledReason={end <= start ? 'Select a range on the timeline first.' : undefined}
      onClick={() => onApply(next)}>Use animation settings</Button>
  </div>;
}

export function FramesPanel({ value, context, onChange, onApply }: PanelProps<FrameOptions>) {
  return <div className="option-fields">
    <VideoSelect tip={tips.frameFormat} value={value.format} onChange={format => onChange({ ...value, format })}
      options={[[ 'png', 'PNG'], ['jpg', 'JPG']]} />
    <VideoSelect tip={tips.frameMode} value={value.mode} onChange={mode => onChange({ ...value, mode })}
      options={[[ 'current', 'Current frame'], ['interval', 'Every N seconds (ZIP)']]} />
    <NumberField tip={tips.frameInterval} value={value.interval} min={0.1} max={3600} step={0.1}
      disabledReason={value.mode !== 'interval' ? 'Choose Every N seconds to set the interval.' : undefined}
      onChange={interval => onChange({ ...value, interval })} />
    <Button type="button" data-apply-action onClick={() => onApply({ ...value, time: context.time })}>Use frame settings</Button>
  </div>;
}

export function MergePanel({ value, context, onChange, onApply }: PanelProps<MergeOptions>) {
  return <div className="option-fields">
    <Notice announce={false}>{context.sources.length < 2 ? 'Add two or more videos to merge.' :
      'Files join in the order shown below the preview. The first clip sets the output shape and frame rate.'}</Notice>
    <NumberField tip={tips.crossfade} value={value.crossfade} min={0} max={5} step={0.1}
      onChange={crossfade => onChange({ ...value, crossfade })} />
    <Button type="button" data-apply-action disabledReason={context.sources.length < 2 ? 'Add two or more videos to merge.' : undefined}
      onClick={() => onApply({ ...value, sources: context.sources })}>Merge videos</Button>
  </div>;
}
