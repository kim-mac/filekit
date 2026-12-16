import { useId, type ReactNode } from 'react';
import { videoOptionTips as tips } from '../../../lib/tools/video/option-tips';
import { videoResolutions, type VideoState } from '../../../lib/video/model';
import type { VideoExportSettings, VideoInfo, VideoJob } from '../../../lib/video/types';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../ui/option-tip';
import { Select, SelectOption } from '../../ui/select';
import { DisabledOptions } from '../../ui/control-hint';
import { ConvertTargets } from '../convert-targets';

export type AudioJob = Extract<VideoJob, { kind: 'audio' }>;
const audioTargets = ['mp3', 'm4a', 'wav'] as const;
export const videoTargets = ['mp4', 'webm', ...audioTargets] as const;
export function audioJob(format?: string, bitrate = 192): AudioJob | undefined {
  const target = audioTargets.find(id => id === format);
  if (target) return { kind: 'audio', format: target, bitrate };
}

export function VideoExportSettingsFields({ inputs, audio, info, state, settings, disabled, onChange }: {
  inputs?: string[];
  audio?: AudioJob;
  info?: VideoInfo;
  state?: VideoState;
  settings: VideoExportSettings;
  disabled: boolean;
  onChange: (changes: Partial<VideoExportSettings>, audio?: AudioJob) => void;
}) {
  const gif = info?.codec === 'gif';
  const target = audio?.format ?? settings.format;
  function changeFormat(format: string) {
    const job = audioJob(format, audio?.bitrate);
    if (job) onChange({}, job);
    else onChange({ format: format as VideoExportSettings['format'] });
  }
  return <DisabledOptions reason={!state ? 'Add a file to export' : disabled ? 'Wait for the current operation to finish.' : undefined}>
  <div className="export-settings">
    <div className="video-setting-block">
      {inputs ? <ConvertTargets tip={tips.format} inputs={inputs} formats={gif ? ['mp4', 'webm'] : videoTargets}
        value={target === 'av1' ? 'webm' : target} onChange={changeFormat} /> :
      <VideoSelect tip={tips.format} value={target} disabled={disabled} onChange={changeFormat}>
        {!gif && <SelectOption value="original">Keep original{info && ` (${info.format.toUpperCase()})`}</SelectOption>}
        <SelectOption value="mp4">MP4 (H.264{!gif && ' + AAC'})</SelectOption>
        <SelectOption value="webm">WebM (VP9{!gif && ' + Opus'})</SelectOption>
        {!gif && <SelectOption value="av1">WebM (AV1 + Opus)</SelectOption>}
        {!gif && audioTargets.map(format => <SelectOption key={format} value={format}>{format.toUpperCase()} (audio only)</SelectOption>)}
      </VideoSelect>}
      {audio ? audio.format !== 'wav' && <VideoSelect tip={tips.extractQuality} value={audio.bitrate ?? 192} disabled={disabled}
        onChange={bitrate => onChange({}, { ...audio, bitrate: Number(bitrate) })}>
        {[128, 192, 256].map(rate => <SelectOption value={rate} key={rate}>{rate} kbps</SelectOption>)}
      </VideoSelect> : <>
        {inputs && (target === 'webm' || target === 'av1') && <VideoSelect tip={tips.webmCodec} value={target}
          disabled={disabled} onChange={changeFormat}>
          <SelectOption value="webm">VP9</SelectOption><SelectOption value="av1">AV1</SelectOption>
        </VideoSelect>}
        <VideoSelect tip={tips.resolution} value={settings.resolution} disabled={disabled}
          onChange={resolution => onChange({ resolution: Number(resolution) })}>
          <SelectOption value={0}>Original resolution</SelectOption>
          {videoResolutions.filter(Boolean).map(resolution => <SelectOption key={resolution} value={resolution}>{resolution === 2160 ? '4K (2160p)' : `${resolution}p`}</SelectOption>)}
        </VideoSelect>
        {!state?.targetMB && <VideoSelect tip={tips.quality} value={settings.quality} disabled={disabled}
          onChange={quality => onChange({ quality: quality as VideoExportSettings['quality'] })}>
          <SelectOption value="high">High</SelectOption>
          <SelectOption value="balanced">Balanced</SelectOption>
          <SelectOption value="small">Small</SelectOption>
        </VideoSelect>}
      </>}
    </div>
    {!audio && !gif && <OptionCheckbox className="image-metadata-check" tip={tips.metadata} disabled={disabled} checked={settings.keepMetadata}
      onChange={event => onChange({ keepMetadata: event.currentTarget.checked })} />}
  </div></DisabledOptions>;
}

function VideoSelect({ tip, value, disabled, onChange, children }: {
  tip: OptionTipText;
  value: string | number;
  disabled: boolean;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  const descriptionId = useId();
  return <div className="field">
    <OptionLabel tip={tip} htmlFor={id} descriptionId={descriptionId} />
    <Select id={id} aria-describedby={descriptionId} value={value} disabled={disabled} onValueChange={onChange}>
      {children}
    </Select>
  </div>;
}
