import { AudioWaveform, Gauge, Volume2 } from 'lucide-react';
import { lazyEngine } from '../../../components/ui/lazy-engine';
import type { AudioFade, AudioSpeed, AudioVolume } from '../../audio/types';
import type { ToolDefinition } from '../../core/contracts';
import { fade, speed, volume } from '../../workers/audio/dsp';
import { numberOption, optionRecord, type AudioState, type AudioToolContext } from './state';

export const audioFadeTool: ToolDefinition<AudioState, AudioFade, AudioState, AudioToolContext> = {
  id: 'fade', name: 'Fade', category: 'audio', icon: AudioWaveform, defaultOptions: { fadeIn: .25, fadeOut: .25, curve: 'linear' },
  description: 'Gradually raise the volume at the start or lower it at the end.',
  parseOptions(value) {
    const input = optionRecord(value);
    return { fadeIn: numberOption(input.fadeIn, 0, 3600), fadeOut: numberOption(input.fadeOut, 0, 3600),
      curve: input.curve === 'smooth' ? 'smooth' : 'linear' };
  },
  async apply(state, options) { return { ...state, stream: fade(state.stream, options) }; },
  OptionsPanel: lazyEngine('Audio', () => import('./panels').then(panels => ({ default: panels.FadePanel }))),
};

export const audioVolumeTool: ToolDefinition<AudioState, AudioVolume, AudioState, AudioToolContext> = {
  id: 'volume', name: 'Volume', category: 'audio', icon: Volume2,
  description: 'Adjust the volume or normalize it to a target level.',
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
  OptionsPanel: lazyEngine('Audio', () => import('./panels').then(panels => ({ default: panels.VolumePanel }))),
};

export const audioSpeedTool: ToolDefinition<AudioState, AudioSpeed, AudioState, AudioToolContext> = {
  id: 'speed', name: 'Speed & pitch', category: 'audio', icon: Gauge,
  description: 'Speed up or slow down the recording, with the option to keep its pitch.',
  defaultOptions: { speed: 1.25, keepPitch: true },
  parseOptions(value) {
    const input = optionRecord(value);
    return { speed: numberOption(input.speed, .5, 2), keepPitch: input.keepPitch === true };
  },
  async apply(state, options) { return { ...state, stream: speed(state.stream, options) }; },
  OptionsPanel: lazyEngine('Audio', () => import('./panels').then(panels => ({ default: panels.SpeedPanel }))),
};
