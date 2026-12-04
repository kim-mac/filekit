import { useId, useState, type ComponentProps } from 'react';
import { Button } from '../../../components/ui/button';
import { OptionInput } from '../../../components/ui/control-hint';
import { Notice } from '../../../components/ui/notice';
import { OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { audioFormats, estimateAudioBytes, formatAudioSize, formatBitrate, formatChannels,
  formatRate, formatTime, outputFormat, parseTime, sampleRates, supportsVariableBitrate } from '../../audio/settings';
import type { AudioConvert, AudioFade, AudioTrim, AudioVolume } from '../../audio/types';
import type { audioConvertTool } from './convert';
import type { audioFadeTool, audioSpeedTool, audioVolumeTool } from './effects';
import { AudioCheck, AudioNumber, AudioSelect } from './fields';
import type { audioMergeTool } from './merge';
import { audioOptionTips } from './option-tips';
import type { audioTrimTool } from './trim';

export function ConvertPanel({ value, onChange, context: { info, duration, timelineRate, timelineChannels } }: ComponentProps<typeof audioConvertTool.OptionsPanel>) {
  const format = outputFormat(value.format, info?.originalFormat);
  const rate = formatRate(format, value.sampleRate || timelineRate);
  const channels = formatChannels(format, value.channels || timelineChannels);
  const bitrate = formatBitrate(format, rate, value.bitrate, channels);
  const lossless = format === 'wav' || format === 'flac';
  const presets = [...new Set([32, 64, 96, 128, 192, 256, 320]
    .map(preset => formatBitrate(format, rate, preset, channels)).concat(bitrate))].sort((a, b) => a - b);
  const variable = supportsVariableBitrate(format);
  const approximate = format === 'flac' || (variable && value.bitrateMode === 'variable');
  return <div className="option-fields">
    <AudioSelect tip={audioOptionTips.convert.format} value={value.format} onChange={format => onChange({ ...value, format: format as AudioConvert['format'] })}>
      {(!info || info.originalFormat) && <option value="original">
        Keep original format{info?.originalFormat && ` (${audioFormats[info.originalFormat]})`}
      </option>}
      {Object.entries(audioFormats).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </AudioSelect>
    <AudioSelect tip={audioOptionTips.convert.bitrate} value={bitrate}
      disabledReason={lossless ? 'Choose a compressed format such as MP3 to set a bitrate.' : undefined}
      onChange={bitrate => onChange({ ...value, bitrate: Number(bitrate) })}>
      {presets.map(preset => <option key={preset} value={preset}>{preset} kbps</option>)}
    </AudioSelect>
    <AudioCheck tip={audioOptionTips.convert.variable} checked={variable && value.bitrateMode === 'variable'}
      disabledReason={!variable ? 'Choose a format that supports variable bitrate, such as MP3.' : undefined}
      onChange={vbr => onChange({ ...value, bitrateMode: vbr ? 'variable' : 'constant' })} />
    <AudioSelect tip={audioOptionTips.convert.sampleRate} value={value.sampleRate} onChange={sampleRate => onChange({ ...value, sampleRate: Number(sampleRate) })}>
      <option value={0}>Source{info && ` (${timelineRate.toLocaleString('en-US')} Hz)`}</option>
      {sampleRates.filter(sampleRate => sampleRate === formatRate(format, sampleRate)).map(sampleRate =>
        <option key={sampleRate} value={sampleRate}>{sampleRate.toLocaleString('en-US')} Hz</option>)}
      {value.sampleRate > 0 && formatRate(format, value.sampleRate) !== value.sampleRate &&
        <option value={value.sampleRate}>{value.sampleRate.toLocaleString('en-US')} Hz</option>}
    </AudioSelect>
    <AudioSelect tip={audioOptionTips.convert.channels} value={value.channels} onChange={channels => onChange({ ...value, channels: Number(channels) as AudioConvert['channels'] })}>
      <option value={0}>Source{info && ` (${timelineChannels})`}</option><option value={1}>Mono</option><option value={2}>Stereo</option>
    </AudioSelect>
    <AudioCheck tip={audioOptionTips.convert.metadata} checked={value.keepMetadata}
      onChange={keepMetadata => onChange({ ...value, keepMetadata })} />
    {(rate !== (value.sampleRate || timelineRate) || channels !== (value.channels || timelineChannels)) &&
      <Notice variant="warning" announce={false}>This format exports at {rate.toLocaleString('en-US')} Hz with {channels} {channels === 1 ? 'channel' : 'channels'}.</Notice>}
    {info && <p className="section-note">Estimated size <strong>{formatAudioSize(estimateAudioBytes(format, duration, rate, channels, bitrate))}</strong>{approximate ? ' · depends on the recording' : ''}</p>}
  </div>;
}

export function FadePanel({ value, onChange }: ComponentProps<typeof audioFadeTool.OptionsPanel>) {
  return <div className="option-fields">
    <AudioNumber tip={audioOptionTips.fade.in} min={0} max={3600} step={.01} value={value.fadeIn}
      onChange={fadeIn => onChange({ ...value, fadeIn })} />
    <AudioNumber tip={audioOptionTips.fade.out} min={0} max={3600} step={.01} value={value.fadeOut}
      onChange={fadeOut => onChange({ ...value, fadeOut })} />
    <AudioSelect tip={audioOptionTips.fade.curve} value={value.curve} onChange={curve => onChange({ ...value, curve: curve as AudioFade['curve'] })}>
      <option value="linear">Linear</option><option value="smooth">Smooth</option>
    </AudioSelect>
  </div>;
}

export function VolumePanel({ value, onChange }: ComponentProps<typeof audioVolumeTool.OptionsPanel>) {
  return <div className="option-fields">
    <AudioSelect tip={audioOptionTips.volume.mode} value={value.mode}
      onChange={mode => onChange({ ...value, mode: mode as AudioVolume['mode'] })}>
      <option value="gain">Gain</option><option value="peak">Normalize peak</option><option value="loudness">Normalize loudness</option>
    </AudioSelect>
    <AudioNumber tip={audioOptionTips.volume.gain} min={-60} max={36} step={.1} value={value.gain}
      disabledReason={value.mode !== 'gain' ? 'Choose Gain to adjust this setting.' : undefined}
      onChange={gain => onChange({ ...value, gain })} />
    <AudioNumber tip={audioOptionTips.volume.peak} min={-30} max={0} step={.1} value={value.peak}
      disabledReason={value.mode !== 'peak' ? 'Choose Normalize peak to set the peak level.' : undefined}
      onChange={peak => onChange({ ...value, peak })} />
    <AudioSelect tip={audioOptionTips.volume.loudness} value={value.loudness}
      disabledReason={value.mode !== 'loudness' ? 'Choose Normalize loudness to set the loudness target.' : undefined}
      onChange={loudness => onChange({ ...value, loudness: Number(loudness) })}>
      <option value={-14}>−14 LUFS · Streaming</option><option value={-16}>−16 LUFS · Podcasts</option>
    </AudioSelect>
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
      `Join ${count} files in Files order. The result uses the selected file’s name.`}</p>
    <AudioNumber tip={audioOptionTips.merge.crossfade} min={0} max={10} step={.01} value={value.crossfade}
      onChange={crossfade => onChange({ ...value, crossfade })} />
    <Button type="button" data-apply-action disabledReason={count < 2 ? 'Add another audio or video file to merge.' : undefined} onClick={event => {
      if (event.currentTarget.form?.reportValidity()) {
        onApply({ ...value, sources: context.otherSources, position: context.position });
      }
    }}>Merge files</Button>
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
    <Button type="button" data-apply-action disabledReason={selectionFrames < 1 ? 'Select part of the waveform first.' : undefined}
      onClick={event => apply('keep', event.currentTarget)}>Keep selection</Button>
    <Button type="button" data-apply-action variant="outline" disabledReason={selectionFrames < 1 || selectionFrames >= Math.round(duration * timelineRate)
      ? 'Select a portion to remove and leave some audio outside the selection.' : undefined}
      onClick={event => apply('remove', event.currentTarget)}>Remove selection</Button>
  </div>;
}
