import { useId, type ReactNode } from 'react';
import { formatAudioSize } from '../../../lib/audio/settings';
import { videoOptionTips as tips } from '../../../lib/tools/video/option-tips';
import { videoDimensions, videoEstimate, videoResolutions, type VideoState } from '../../../lib/video/model';
import type { VideoExportSettings, VideoInfo } from '../../../lib/video/types';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../ui/option-tip';
import { Select } from '../../ui/select';
import { DisabledOptions } from '../../ui/control-hint';

export function VideoExportSettingsFields({ info, state, settings, disabled, onChange }: {
  info?: VideoInfo;
  state?: VideoState;
  settings: VideoExportSettings;
  disabled: boolean;
  onChange: (changes: Partial<VideoExportSettings>) => void;
}) {
  const dimensions = state && videoDimensions(state, settings);
  const estimate = state && videoEstimate({ ...state, job: undefined }, settings);
  return <DisabledOptions reason={!state ? 'Add a file to export' : disabled ? 'Wait for the current operation to finish.' : undefined}>
  <div className="video-export-settings">
    <div className="video-setting-block">
      <VideoSelect tip={tips.format} value={settings.format} disabled={disabled}
        onChange={format => onChange({ format: format as VideoExportSettings['format'] })}>
        <option value="original">Keep original{info && ` (${info.format.toUpperCase()})`}</option>
        <option value="mp4">MP4 (H.264 + AAC)</option>
        <option value="webm">WebM (VP9 + Opus)</option>
        <option value="av1">WebM (AV1 + Opus)</option>
      </VideoSelect>
      <VideoSelect tip={tips.resolution} value={settings.resolution} disabled={disabled}
        onChange={resolution => onChange({ resolution: Number(resolution) })}>
        <option value={0}>Original resolution</option>
        {videoResolutions.filter(Boolean).map(resolution => <option key={resolution} value={resolution}>{resolution === 2160 ? '4K (2160p)' : `${resolution}p`}</option>)}
      </VideoSelect>
      <VideoSelect tip={tips.quality} value={settings.quality} disabled={disabled}
        onChange={quality => onChange({ quality: quality as VideoExportSettings['quality'] })}>
        <option value="high">High</option>
        <option value="balanced">Balanced</option>
        <option value="small">Small</option>
      </VideoSelect>
    </div>
    <OptionCheckbox className="image-metadata-check" tip={tips.metadata} disabled={disabled} checked={settings.keepMetadata}
      onChange={event => onChange({ keepMetadata: event.currentTarget.checked })} />
    {dimensions && <p className="setting-row">Dimensions <strong>{dimensions.width} × {dimensions.height} px</strong></p>}
    {estimate !== undefined && <p className="setting-row">Estimated output size <strong aria-live="polite">{formatAudioSize(estimate)}</strong></p>}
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
    <Select id={id} aria-describedby={descriptionId} value={value} disabled={disabled} onChange={event => onChange(event.currentTarget.value)}>
      {children}
    </Select>
  </div>;
}
