import { AudioWaveform, Gauge, Volume2 } from 'lucide-react';
import type { AudioFade, AudioSpeed, AudioVolume } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { fade, speed, volume } from '../../workers/audio/dsp';
import { AudioCheck, AudioNumber, AudioSelect } from './fields';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

export const audioFadeTool: ToolDefinition<AudioState, AudioFade, AudioState, AudioToolContext> = {
  id: 'fade', name: 'Fade', category: 'audio', icon: AudioWaveform, defaultOptions: { fadeIn: .25, fadeOut: .25, curve: 'linear' },
  parseOptions(value) {
    const input = optionRecord(value);
    return { fadeIn: numberOption(input.fadeIn, 0, 3600), fadeOut: numberOption(input.fadeOut, 0, 3600),
      curve: input.curve === 'smooth' ? 'smooth' : 'linear' };
  },
  async apply(state, options) { return { ...state, stream: fade(state.stream, options) }; },
  OptionsPanel({ value, onChange }) {
    return <div className="option-fields">
      <AudioNumber label="Fade in (seconds)" min={0} max={3600} step={.01} value={value.fadeIn}
        onChange={fadeIn => onChange({ ...value, fadeIn })} />
      <AudioNumber label="Fade out (seconds)" min={0} max={3600} step={.01} value={value.fadeOut}
        onChange={fadeOut => onChange({ ...value, fadeOut })} />
      <AudioSelect label="Fade curve" value={value.curve} onChange={curve => onChange({ ...value, curve: curve as AudioFade['curve'] })}>
        <option value="linear">Linear</option><option value="smooth">Smooth</option>
      </AudioSelect>
    </div>;
  },
};

export const audioVolumeTool: ToolDefinition<AudioState, AudioVolume, AudioState, AudioToolContext> = {
  id: 'volume', name: 'Volume', category: 'audio', icon: Volume2,
  defaultOptions: { mode: 'gain', gain: 0, peak: -1, loudness: -14 },
  parseOptions(value) {
    const input = optionRecord(value);
    return { mode: input.mode === 'peak' || input.mode === 'loudness' ? input.mode : 'gain',
      gain: numberOption(input.gain, -60, 36), peak: numberOption(input.peak, -30, 0), loudness: numberOption(input.loudness, -36, -5) };
  },
  async apply(state, options) {
    // The preview renderer measures clipping as it builds the final waveform.
    const { stream } = await volume(state.stream, options, fraction => state.reportAnalysis('Measuring level', fraction),
      { detectClipping: false });
    return { ...state, stream };
  },
  OptionsPanel({ value, onChange }) {
    return <div className="option-fields">
      <AudioSelect label="Volume adjustment" value={value.mode}
        onChange={mode => onChange({ ...value, mode: mode as AudioVolume['mode'] })}>
        <option value="gain">Gain</option><option value="peak">Normalize peak</option><option value="loudness">Normalize loudness</option>
      </AudioSelect>
      {value.mode === 'gain' && <AudioNumber key="gain" label="Gain (dB)" min={-60} max={36} step={.1} value={value.gain}
        onChange={gain => onChange({ ...value, gain })} />}
      {value.mode === 'peak' && <AudioNumber key="peak" label="Peak target (dBFS)" min={-30} max={0} step={.1} value={value.peak}
        onChange={peak => onChange({ ...value, peak })} />}
      {value.mode === 'loudness' && <AudioSelect label="Loudness target" value={value.loudness}
        onChange={loudness => onChange({ ...value, loudness: Number(loudness) })}>
        <option value={-14}>−14 LUFS · Streaming</option><option value={-16}>−16 LUFS · Podcasts</option>
      </AudioSelect>}
    </div>;
  },
};

export const audioSpeedTool: ToolDefinition<AudioState, AudioSpeed, AudioState, AudioToolContext> = {
  id: 'speed', name: 'Speed & pitch', category: 'audio', icon: Gauge,
  defaultOptions: { speed: 1.25, keepPitch: true },
  parseOptions(value) {
    const input = optionRecord(value);
    return { speed: numberOption(input.speed, .5, 2), keepPitch: input.keepPitch === true };
  },
  async apply(state, options) { return { ...state, stream: speed(state.stream, options) }; },
  OptionsPanel({ value, onChange }) {
    return <div className="option-fields">
      <AudioNumber label="Speed (×)" min={.5} max={2} step={.01} value={value.speed}
        onChange={speed => onChange({ ...value, speed })} />
      <AudioCheck label="Keep pitch" checked={value.keepPitch} onChange={keepPitch => onChange({ ...value, keepPitch })} />
    </div>;
  },
};
