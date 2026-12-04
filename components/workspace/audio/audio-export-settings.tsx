import { audioFormats, estimateAudioBytes, formatAudioSize, formatBitrate, formatChannels,
  formatRate, outputFormat, sampleRates, supportsVariableBitrate } from '../../../lib/audio/settings';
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
        {(!info || info.originalFormat) && <option value="original">
          Keep original format{info?.originalFormat && ` (${audioFormats[info.originalFormat]})`}
        </option>}
        {Object.entries(audioFormats).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </AudioSelect>
      <AudioSelect tip={audioOptionTips.export.bitrate} value={bitrate}
        disabledReason={lossless ? 'Choose a compressed format such as MP3 to set a bitrate.' : undefined}
        onChange={bitrate => onChange({ ...value, bitrate: Number(bitrate) })}>
        {presets.map(preset => <option key={preset} value={preset}>{preset} kbps</option>)}
      </AudioSelect>
      <AudioCheck tip={audioOptionTips.export.variable} checked={variable && value.bitrateMode === 'variable'}
        disabledReason={!variable ? 'Choose a format that supports variable bitrate, such as MP3.' : undefined}
        onChange={vbr => onChange({ ...value, bitrateMode: vbr ? 'variable' : 'constant' })} />
      <AudioSelect tip={audioOptionTips.export.sampleRate} value={value.sampleRate} onChange={sampleRate => onChange({ ...value, sampleRate: Number(sampleRate) })}>
        <option value={0}>Source{info && ` (${timelineRate.toLocaleString('en-US')} Hz)`}</option>
        {sampleRates.filter(sampleRate => sampleRate === formatRate(format, sampleRate)).map(sampleRate =>
          <option key={sampleRate} value={sampleRate}>{sampleRate.toLocaleString('en-US')} Hz</option>)}
        {value.sampleRate > 0 && formatRate(format, value.sampleRate) !== value.sampleRate &&
          <option value={value.sampleRate}>{value.sampleRate.toLocaleString('en-US')} Hz</option>}
      </AudioSelect>
      <AudioSelect tip={audioOptionTips.export.channels} value={value.channels} onChange={channels => onChange({ ...value, channels: Number(channels) as AudioConvert['channels'] })}>
        <option value={0}>Source{info && ` (${timelineChannels})`}</option><option value={1}>Mono</option><option value={2}>Stereo</option>
      </AudioSelect>
      <AudioCheck tip={audioOptionTips.export.metadata} checked={value.keepMetadata}
        onChange={keepMetadata => onChange({ ...value, keepMetadata })} />
      {(rate !== (value.sampleRate || timelineRate) || channels !== (value.channels || timelineChannels)) &&
        <Notice variant="warning" announce={false}>This format exports at {rate.toLocaleString('en-US')} Hz with {channels} {channels === 1 ? 'channel' : 'channels'}.</Notice>}
      {info && <p className="section-note">Estimated size <strong>{formatAudioSize(estimateAudioBytes(format, duration, rate, channels, bitrate))}</strong>{approximate ? ' · depends on the recording' : ''}</p>}
    </div>
  </DisabledOptions>;
}
