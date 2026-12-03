import { Repeat2 } from 'lucide-react';
import { audioFormats, defaultAudioConvert, estimateAudioBytes, formatAudioSize, formatBitrate, formatChannels,
  formatRate, outputFormat, sampleRates, supportsVariableBitrate } from '../../audio/settings';
import type { AudioConvert } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { Notice } from '../../../components/ui/notice';
import { AudioCheck, AudioSelect } from './fields';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

function parse(value: unknown): AudioConvert {
  const input = optionRecord(value);
  const format = input.format as AudioConvert['format'];
  if (format !== 'original' && !Object.hasOwn(audioFormats, format)) throw new Error('Choose an audio format.');
  return {
    format,
    bitrate: numberOption(input.bitrate, 32, 320),
    bitrateMode: input.bitrateMode === 'variable' ? 'variable' : 'constant',
    sampleRate: numberOption(input.sampleRate, 0, 192000),
    channels: numberOption(input.channels, 0, 2) as AudioConvert['channels'],
    keepMetadata: input.keepMetadata === true,
  };
}

export const audioConvertTool: ToolDefinition<AudioState, AudioConvert, AudioState, AudioToolContext> = {
  id: 'convert', name: 'Convert', category: 'audio', icon: Repeat2, defaultOptions: defaultAudioConvert,
  parseOptions: parse,
  async apply(state, options) { return { ...state, convert: options }; },
  OptionsPanel({ value, onChange, context: { info, duration, timelineRate, timelineChannels } }) {
    const format = outputFormat(value.format, info.originalFormat);
    const rate = formatRate(format, value.sampleRate || timelineRate);
    const channels = formatChannels(format, value.channels || timelineChannels);
    const bitrate = formatBitrate(format, rate, value.bitrate, channels);
    const lossless = format === 'wav' || format === 'flac';
    const presets = [...new Set([32, 64, 96, 128, 192, 256, 320]
      .map(preset => formatBitrate(format, rate, preset, channels)).concat(bitrate))].sort((a, b) => a - b);
    const variable = supportsVariableBitrate(format);
    const approximate = format === 'flac' || (variable && value.bitrateMode === 'variable');
    return <div className="option-fields">
      <AudioSelect label="Output format" value={value.format} onChange={format => onChange({ ...value, format: format as AudioConvert['format'] })}>
        {info.originalFormat && <option value="original">Keep original format ({audioFormats[info.originalFormat]})</option>}
        {Object.entries(audioFormats).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </AudioSelect>
      {!lossless && <>
        <AudioSelect label="Bitrate" value={bitrate} onChange={bitrate => onChange({ ...value, bitrate: Number(bitrate) })}>
          {presets.map(preset => <option key={preset} value={preset}>{preset} kbps</option>)}
        </AudioSelect>
        {variable && <AudioCheck label="Variable bitrate" checked={value.bitrateMode === 'variable'}
          onChange={vbr => onChange({ ...value, bitrateMode: vbr ? 'variable' : 'constant' })} />}
      </>}
      <AudioSelect label="Sample rate" value={value.sampleRate} onChange={sampleRate => onChange({ ...value, sampleRate: Number(sampleRate) })}>
        <option value={0}>Source ({timelineRate.toLocaleString('en-US')} Hz)</option>
        {sampleRates.filter(sampleRate => sampleRate === formatRate(format, sampleRate)).map(sampleRate =>
          <option key={sampleRate} value={sampleRate}>{sampleRate.toLocaleString('en-US')} Hz</option>)}
        {value.sampleRate > 0 && formatRate(format, value.sampleRate) !== value.sampleRate &&
          <option value={value.sampleRate}>{value.sampleRate.toLocaleString('en-US')} Hz</option>}
      </AudioSelect>
      <AudioSelect label="Channels" value={value.channels} onChange={channels => onChange({ ...value, channels: Number(channels) as AudioConvert['channels'] })}>
        <option value={0}>Source ({timelineChannels})</option><option value={1}>Mono</option><option value={2}>Stereo</option>
      </AudioSelect>
      <AudioCheck label="Keep title, artist, album, and cover art where supported" checked={value.keepMetadata}
        onChange={keepMetadata => onChange({ ...value, keepMetadata })} />
      {(rate !== (value.sampleRate || timelineRate) || channels !== (value.channels || timelineChannels)) &&
        <Notice variant="warning" announce={false}>This format exports at {rate.toLocaleString('en-US')} Hz with {channels} {channels === 1 ? 'channel' : 'channels'}.</Notice>}
      <p className="section-note">Estimated size <strong>{formatAudioSize(estimateAudioBytes(format, duration, rate, channels, bitrate))}</strong>{approximate ? ' · depends on the recording' : ''}</p>
    </div>;
  },
};
