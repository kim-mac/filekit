import { audioFormats, estimateAudioBytes, formatAudioSize, formatBitrate, formatChannels,
  formatRate, outputFormat, sampleRates, supportsVariableBitrate } from '../../../lib/audio/settings';
import { SelectOption } from '../../ui/select';
import type { AudioConvert, AudioInfo } from '../../../lib/audio/types';
import { AudioCheck, AudioSelect } from '../../../lib/tools/audio/fields';
import { audioOptionTips } from '../../../lib/tools/audio/option-tips';
import { DisabledOptions } from '../../ui/control-hint';
import { Notice } from '../../ui/notice';

export function AudioExportSettings({ value, onChange, info, duration, timelineRate, timelineChannels, disabled }: {
  value: AudioConvert;
  onChange: (value: AudioConvert) => void;
  info?: AudioInfo;
  duration: number;
  timelineRate: number;
  timelineChannels: number;
  disabled: boolean;
}) {
  const format = outputFormat(value.format, info?.originalFormat);
  const rate = formatRate(format, value.sampleRate || timelineRate);
  const channels = formatChannels(format, value.channels || timelineChannels);
  const bitrate = formatBitrate(format, rate, value.bitrate, channels);
  const lossless = format === 'wav' || format === 'flac';
  const presets = [...new Set([32, 64, 96, 128, 192, 256, 320]
    .map(preset => formatBitrate(format, rate, preset, channels)).concat(bitrate))].sort((a, b) => a - b);
  const variable = supportsVariableBitrate(format);
  const approximate = format === 'flac' || (variable && value.bitrateMode === 'variable');
  return <DisabledOptions reason={!info ? 'Add a file to export' : disabled ? 'Wait for the current operation to finish.' : undefined}>
    <div className="audio-export-settings option-fields">
      <AudioSelect tip={audioOptionTips.export.format} value={value.format} onChange={format => onChange({ ...value, format: format as AudioConvert['format'] })}>
        {(!info || info.originalFormat) && <SelectOption value="original">
          Keep original format{info?.originalFormat && ` (${audioFormats[info.originalFormat]})`}
        </SelectOption>}
        {Object.entries(audioFormats).map(([id, label]) => <SelectOption key={id} value={id}>{label}</SelectOption>)}
      </AudioSelect>
      {!lossless && <AudioSelect tip={audioOptionTips.export.bitrate} value={bitrate}
        onChange={bitrate => onChange({ ...value, bitrate: Number(bitrate) })}>
        {presets.map(preset => <SelectOption key={preset} value={preset}>{preset} kbps</SelectOption>)}
      </AudioSelect>}
      {variable && <AudioCheck tip={audioOptionTips.export.variable} checked={value.bitrateMode === 'variable'}
        onChange={vbr => onChange({ ...value, bitrateMode: vbr ? 'variable' : 'constant' })} />}
      <AudioSelect tip={audioOptionTips.export.sampleRate} value={value.sampleRate} onChange={sampleRate => onChange({ ...value, sampleRate: Number(sampleRate) })}>
        <SelectOption value={0}>Source{info && ` (${timelineRate.toLocaleString('en-US')} Hz)`}</SelectOption>
        {sampleRates.filter(sampleRate => sampleRate === formatRate(format, sampleRate)).map(sampleRate =>
          <SelectOption key={sampleRate} value={sampleRate}>{sampleRate.toLocaleString('en-US')} Hz</SelectOption>)}
        {value.sampleRate > 0 && formatRate(format, value.sampleRate) !== value.sampleRate &&
          <SelectOption value={value.sampleRate}>{value.sampleRate.toLocaleString('en-US')} Hz</SelectOption>}
      </AudioSelect>
      <AudioSelect tip={audioOptionTips.export.channels} value={value.channels} onChange={channels => onChange({ ...value, channels: Number(channels) as AudioConvert['channels'] })}>
        <SelectOption value={0}>Source{info && ` (${timelineChannels})`}</SelectOption><SelectOption value={1}>Mono</SelectOption><SelectOption value={2}>Stereo</SelectOption>
      </AudioSelect>
      <AudioCheck tip={audioOptionTips.export.metadata} checked={value.keepMetadata}
        onChange={keepMetadata => onChange({ ...value, keepMetadata })} />
      {(rate !== (value.sampleRate || timelineRate) || channels !== (value.channels || timelineChannels)) &&
        <Notice variant="warning" announce={false}>This format exports at {rate.toLocaleString('en-US')} Hz with {channels} {channels === 1 ? 'channel' : 'channels'}.</Notice>}
      {info && <p className="section-note">Estimated size <strong>{formatAudioSize(estimateAudioBytes(format, duration, rate, channels, bitrate))}</strong>{approximate ? ' · depends on the recording' : ''}</p>}
    </div>
  </DisabledOptions>;
}
