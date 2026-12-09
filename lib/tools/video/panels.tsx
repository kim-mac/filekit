'use client';

import { ArrowDownToLine, X } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button } from '../../../components/ui/button';
import { useDisabledReason } from '../../../components/ui/control-hint';
import { FilePicker, NumberInput } from '../../../components/ui/field-inputs';
import { Slider } from '../../../components/ui/slider';
import { ChoiceGroup } from '../../../components/ui/choice-group';
import { adjustCropBounds, centeredCrop } from '../../core/crop-bounds';
import { combineOrientations, editGeometry, fullBounds, fullGeometry, geometrySize, orientBounds, orientedSize } from '../image/geometry';
import { VideoCropOverlay } from './crop-overlay';
import { Select, SelectOption } from '../../../components/ui/select';
import { Notice } from '../../../components/ui/notice';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { ToolPanelAction } from '../../../components/workspace/tool-panel-action';
import { formatAudioSize, formatTime } from '../../audio/settings';
import { cropRatios, hasAudio, videoCropOrientation, videoDuration, videoEstimate, videoQualities, videoResolutions, videoSettings, type AudioOptions, type CropOptions, type ResizeOptions, type SpeedOptions, type TrimOptions } from '../../video/model';
import type { VideoImageJob, VideoJob } from '../../video/types';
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
    <Select id={id} value={value} onValueChange={selection => {
        const choice = options.find(([key]) => String(key) === selection);
        if (choice) onChange(choice[0]);
    }}>{options.map(([key, label]) => <SelectOption key={key} value={key}>{label}</SelectOption>)}</Select>
  </div>;
}

function NumericField({ tip, value, onChange, min, max, step = 1, suffix, slider }: {
  tip: OptionTipText; value: number; onChange: (value: number) => void; min: number; max: number;
  step?: number; suffix: string; slider?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  return <div className="field">
    <OptionLabel tip={tip} htmlFor={id} />
    <div className={slider ? 'video-slider-field' : undefined}>
      {slider && <Slider aria-label={`${tip[0]} slider`} min={min} max={max} step={step} value={[value]}
        onValueChange={([next]) => { setDraft(undefined); onChange(next); }} />}
      <NumberInput id={id} min={min} max={max} step={step} suffix={suffix}
        value={draft ?? value} onBlur={() => setDraft(undefined)} onChange={event => {
          const input = event.currentTarget;
          if (input.value && input.validity.valid) {
            setDraft(undefined);
            onChange(input.valueAsNumber);
          } else setDraft(input.value);
        }} />
    </div>
  </div>;
}

function SeparateDownload({ context, job, label, reason, dockAction = false }: {
  context: VideoToolContext; job?: VideoJob; label: string; reason?: string; dockAction?: boolean;
}) {
  const action = job && !context.downloading && <Button type="button" disabledReason={reason} onClick={() => context.download?.(job)}>
    <ArrowDownToLine aria-hidden /> {label}
  </Button>;
  return <>
    {dockAction ? <ToolPanelAction>{action}</ToolPanelAction> : action}
    {context.downloadFeedback}
  </>;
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
    <ToolPanelAction><Button type="button" data-apply-action disabledReason={!canTrim ? 'Select a range on the timeline first.' : undefined}
      onClick={() => onApply({ ...value, ranges: value.ranges.length ? value.ranges : [context.selection] })}>Apply trim</Button></ToolPanelAction>
  </div>;
}

export function CropPanel({ value, context, onChange }: PanelProps<CropOptions>) {
  const source = context.state.segments[0];
  const orientation = videoCropOrientation(value);
  const size = orientedSize(source ?? { width: 1, height: 1 }, orientation);
  const bounds = value.bounds ?? fullBounds;
  const output = source && geometrySize(editGeometry(fullGeometry(source), bounds, orientation));
  const percent = (fraction: number) => Number((fraction * 100).toFixed(2));
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  const updateBounds = (next: typeof bounds) => onChange({ ...value, bounds: next });

  function transform(changes: Partial<CropOptions>) {
    const next = { ...value, ...changes };
    const inverse = orientation === 6 ? 8 : orientation === 8 ? 6 : orientation;
    const delta = combineOrientations(inverse, videoCropOrientation(next));
    let preset = value.preset;
    if (delta >= 5) {
      if (preset === '16:9') preset = '9:16';
      else if (preset === '9:16') preset = '16:9';
      else if (preset === '4:5') preset = 'free';
    }
    onChange({ ...next, preset, bounds: orientBounds(bounds, delta) });
  }

  return <div className="option-fields">
    {source && context.cropTarget && context.setCropOrientation &&
      <VideoCropOverlay target={context.cropTarget} size={size} bounds={bounds} aspect={cropRatios[value.preset]}
        orientation={orientation} setOrientation={context.setCropOrientation} onChange={updateBounds} />}
    <VideoSelect tip={tips.cropPreset} value={value.preset} onChange={preset => onChange({
      ...value, preset, bounds: preset === 'free' ? bounds : centeredCrop(size, cropRatios[preset]),
    })} options={[[ 'free', 'Free crop'], ['16:9', '16:9 Landscape'], ['9:16', '9:16 Portrait'], ['1:1', '1:1 Square'], ['4:5', '4:5 Feed']]} />
    {value.preset === 'free' && <div className="grid grid-cols-2 gap-2">
      <NumericField tip={tips.cropLeft} suffix="%" value={percent(bounds.left)} min={0} max={percent(1 - width)} step={0.01}
        onChange={left => updateBounds(adjustCropBounds(bounds, 'move', left / 100 - bounds.left, 0, size, 0))} />
      <NumericField tip={tips.cropTop} suffix="%" value={percent(bounds.top)} min={0} max={percent(1 - height)} step={0.01}
        onChange={top => updateBounds(adjustCropBounds(bounds, 'move', 0, top / 100 - bounds.top, size, 0))} />
      <NumericField tip={tips.cropWidth} suffix="%" value={percent(width)} min={0.01} max={percent(1 - bounds.left)} step={0.01}
        onChange={next => updateBounds(adjustCropBounds(bounds, 'right', next / 100 - width, 0, size, 0))} />
      <NumericField tip={tips.cropHeight} suffix="%" value={percent(height)} min={0.01} max={percent(1 - bounds.top)} step={0.01}
        onChange={next => updateBounds(adjustCropBounds(bounds, 'bottom', 0, next / 100 - height, size, 0))} />
    </div>}
    <VideoSelect tip={tips.rotation} value={value.rotation} onChange={rotation => transform({ rotation })}
      options={[[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']]} />
    <Check tip={tips.flipX} checked={value.flipX} onChange={flipX => transform({ flipX })} />
    <Check tip={tips.flipY} checked={value.flipY} onChange={flipY => transform({ flipY })} />
    {output && <p className="setting-row">Output size <output aria-label="Crop output size">
      {Math.max(2, output.width)} × {Math.max(2, output.height)}
    </output></p>}
    {source && !context.cropPreviewReady && <Notice announce={false}>
      The crop box appears when the preview can show the current framing.
    </Notice>}
    <p className="section-note">Drag the crop box or its handles. Use the arrow keys to adjust it, or hold Shift to move faster.</p>
  </div>;
}
export function ResizePanel({ value, context, onChange }: PanelProps<ResizeOptions>) {
  const state = { ...context.state, resize: value, targetMB: value.targetMB, job: undefined };
  return <div className="option-fields">
    <VideoSelect tip={tips.resolution} value={value.resolution} onChange={resolution => onChange({ ...value, resolution })}
      options={resolutionOptions} />
    <NumericField suffix="MB" tip={tips.targetSize} value={value.targetMB} min={0} max={100000} step={0.1}
      onChange={targetMB => onChange({ ...value, targetMB })} />
    {value.targetMB === 0 && <VideoSelect tip={tips.quality} value={value.quality} onChange={quality => onChange({ ...value, quality })}
      options={qualityOptions} />}
    {state.segments.length > 0 && <p className="section-note">Estimated size {formatAudioSize(videoEstimate(state, videoSettings(state)))}</p>}
  </div>;
}

type AudioJob = Extract<VideoJob, { kind: 'audio' }>;

export function AudioPanel({ value, context, onChange, onApply }: PanelProps<AudioOptions>) {
  const [format, setFormat] = useState<AudioJob['format']>('mp3');
  const [bitrate, setBitrate] = useState(192);
  const [replacementInfo, setReplacementInfo] = useState<{ file: File; duration?: number; error?: string }>();
  const { audioDuration } = context;
  const file = value.replacement;
  const info = replacementInfo?.file === file ? replacementInfo : undefined;
  const length = videoDuration(context.state);
  const differs = info?.duration !== undefined && Math.abs(info.duration - length) >= .05;
  useEffect(() => {
    if (!file || !audioDuration) return;
    const controller = new AbortController();
    void audioDuration(file, controller.signal).then(duration => {
      if (!controller.signal.aborted) setReplacementInfo({ file, duration });
    }, () => {
      if (!controller.signal.aborted) setReplacementInfo({ file, error: 'Could not read this audio file. Try a WAV, MP3, or M4A.' });
    });
    return () => controller.abort();
  }, [audioDuration, file]);

  return <div className="option-fields">
    <section className="option-fields" aria-label="Audio in this video">
      <h4>Audio in this video</h4>
      <Check tip={tips.mute} checked={value.mute} onChange={mute => onChange({ ...value, mute })} />
      {!value.mute && <NumericField tip={tips.gain} value={value.gain} min={0} max={400} suffix="%" slider
        onChange={gain => onChange({ ...value, gain })} />}
      <Check tip={tips.normalize} checked={value.normalize} onChange={normalize => onChange({ ...value, normalize })} />
      <FilePicker tip={tips.replacement} buttonLabel="Choose audio file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.webm"
        onFile={replacement => onChange({ ...value, replacement, loopReplacement: false, mute: false })} />
      {file && <div className="video-replacement">
        <span><strong>{file.name}</strong>{info?.duration !== undefined && <small>{formatTime(info.duration, 1)}</small>}</span>
        <Button type="button" variant="ghost" size="icon" aria-label="Remove replacement audio" title="Remove replacement audio"
          onClick={() => onChange({ ...value, replacement: undefined, loopReplacement: false })}><X aria-hidden /></Button>
      </div>}
      {file && !info && <p className="section-note" role="status">Reading audio duration…</p>}
      {info?.error && <Notice variant="error">{info.error}</Notice>}
      {differs && <Check tip={tips.loopReplacement} checked={Boolean(value.loopReplacement)}
        onChange={loopReplacement => onChange({ ...value, loopReplacement })} />}
      {context.state.segments.length > 0 && !hasAudio(context.state) && !file &&
        <Notice announce={false}>The current timeline has no audible track. You can add a replacement or turn off mute.</Notice>}
      <ToolPanelAction><Button type="button" variant="outline" data-apply-action
        disabledReason={file && info?.duration === undefined ? 'Choose a readable audio file or remove the replacement.' : undefined}
        onClick={() => onApply({ ...value, extract: undefined })}>Apply audio</Button></ToolPanelAction>
    </section>
    <section className="option-fields video-extract-section" aria-label="Extract audio">
      <h4>Extract audio</h4>
      <VideoSelect tip={tips.extractFormat} value={format} onChange={setFormat}
        options={[[ 'mp3', 'MP3'], ['m4a', 'M4A'], ['wav', 'WAV']]} />
      {format !== 'wav' && <VideoSelect tip={tips.extractQuality} value={bitrate} onChange={setBitrate}
        options={[[128, '128 kbps'], [192, '192 kbps'], [256, '256 kbps']]} />}
      <SeparateDownload context={context} job={{ kind: 'audio', format, bitrate }} label="Extract audio"
        reason={hasAudio(context.state) ? undefined : 'Apply audio with an audible track before extracting.'} />
    </section>
  </div>;
}

export function SpeedPanel({ value, context, onChange }: PanelProps<SpeedOptions>) {
  const muted = context.state.segments.some(segment => segment.speed * value.rate < 0.5 || segment.speed * value.rate > 2);
  const length = videoDuration(context.state);
  const duration = (seconds: number) => formatTime(seconds, Number.isInteger(seconds) ? 0 : 1);
  const reason = useDisabledReason();
  return <div className="option-fields">
    <fieldset>
      <legend><OptionLabel tip={tips.speedPresets} /></legend>
      <ChoiceGroup label={tips.speedPresets[0]} className="video-speed-presets" disabled={Boolean(reason)}
        value={String(value.rate)} onChange={rate => onChange({ ...value, rate: Number(rate) })}
        items={[.25, .5, 1, 1.5, 2, 4].map(rate => ({ value: String(rate), label: `${rate}×` }))} />
    </fieldset>
    <NumericField tip={tips.speed} value={value.rate} min={0.25} max={4} step={0.01} suffix="×" slider
      onChange={rate => onChange({ ...value, rate })} />
    <Check tip={tips.pitch} checked={value.keepPitch} onChange={keepPitch => onChange({ ...value, keepPitch })} />
    {length > 0 && <p className="setting-row">Duration <output aria-label="Resulting duration">{duration(length)} → {duration(length / value.rate)}</output></p>}
    {muted && <Notice variant="warning" announce={false}>Audio is muted in portions below 0.5× or above 2×.</Notice>}
  </div>;
}
export type AnimationOptions = Omit<Extract<VideoImageJob, { kind: 'animation' }>, 'kind'>;
export type FrameOptions = Omit<Extract<VideoImageJob, { kind: 'frames' }>, 'kind'>;

export function AnimationPanel({ value, context, onChange }: PanelProps<AnimationOptions>) {
  const [start, end] = context.selection;
  const next = { ...value, start, end };
  const estimate = end > start ? videoEstimate({ ...context.state, job: { kind: 'animation', ...next } }, videoSettings(context.state)) : undefined;
  return <div className="option-fields">
    <VideoSelect tip={tips.animationFormat} value={value.format} onChange={format => onChange({ ...value, format })}
      options={[[ 'gif', 'GIF'], ['webp', 'WebP']]} />
    <div className="field"><OptionLabel tip={tips.animationRange} /><span>{formatTime(start)} – {formatTime(end)}</span></div>
    <NumericField suffix="fps" tip={tips.animationFps} value={value.fps} min={1} max={30} onChange={fps => onChange({ ...value, fps })} />
    <NumericField suffix="px" tip={tips.animationWidth} value={value.width} min={16} max={1920} onChange={width => onChange({ ...value, width })} />
    <Check tip={tips.animationLoop} checked={value.loop} onChange={loop => onChange({ ...value, loop })} />
    {estimate !== undefined && <p className="section-note">Estimated size {formatAudioSize(estimate)}</p>}
    <SeparateDownload context={context} job={{ kind: 'animation', ...next }} label={value.format === 'gif' ? 'Export GIF' : 'Export WebP'}
      reason={end <= start ? 'Select a range on the timeline first.' : undefined} dockAction />
  </div>;
}

export function FramesPanel({ value, context, onChange }: PanelProps<FrameOptions>) {
  const [confirmed, setConfirmed] = useState<{ value: FrameOptions; revision?: object; time: number }>();
  const job: VideoJob | undefined = confirmed?.value === value && confirmed.revision === context.revision
    ? { kind: 'frames', ...value, time: confirmed.time } : undefined;
  return <div className="option-fields">
    <VideoSelect tip={tips.frameFormat} value={value.format} onChange={format => onChange({ ...value, format })}
      options={[[ 'png', 'PNG'], ['jpg', 'JPG']]} />
    <VideoSelect tip={tips.frameMode} value={value.mode} onChange={mode => onChange({ ...value, mode })}
      options={[[ 'current', 'Current frame'], ['interval', 'Every N seconds (ZIP)']]} />
    {value.mode === 'interval' && <NumericField suffix="s" tip={tips.frameInterval} value={value.interval} min={0.1} max={3600} step={0.1}
      onChange={interval => onChange({ ...value, interval })} />}
    <ToolPanelAction><Button type="button" variant="outline" data-apply-action
      onClick={() => setConfirmed({ value, revision: context.revision, time: context.time })}>Use frame settings</Button></ToolPanelAction>
    <SeparateDownload context={context} job={job} label="Export frames" dockAction />
  </div>;
}

export function MergePanel({ value, context, onChange, onApply }: PanelProps<MergeOptions>) {
  return <div className="option-fields">
    <Notice announce={false}>{context.sources.length < 2 ? 'Add two or more videos to merge.' :
      'Files join in the order shown below the preview. The first clip sets the output shape and frame rate.'}</Notice>
    <p className="section-note">Creates a new file. Your originals stay unchanged.</p>
    <NumericField suffix="s" tip={tips.crossfade} value={value.crossfade} min={0} max={5} step={0.1}
      onChange={crossfade => onChange({ ...value, crossfade })} />
    <ToolPanelAction><Button type="button" data-apply-action disabledReason={context.sources.length < 2 ? 'Add two or more videos to merge.' : undefined}
      onClick={() => onApply({ ...value, sources: context.sources })}>Merge videos</Button></ToolPanelAction>
  </div>;
}
