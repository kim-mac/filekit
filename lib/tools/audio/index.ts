import { CategoryRegistry } from '../../core/registry';
import { audioConvertTool } from './convert';
import { audioFadeTool, audioSpeedTool, audioVolumeTool } from './effects';
import { audioMergeTool } from './merge';
import type { AudioState, AudioToolContext } from './state';
import { audioTrimTool } from './trim';

export const audioTools = new CategoryRegistry<AudioState, AudioToolContext>('audio');
audioTools.register(audioConvertTool, { visible: false });
audioTools.register(audioTrimTool);
audioTools.register(audioFadeTool);
audioTools.register(audioVolumeTool);
audioTools.register(audioSpeedTool);
audioTools.register(audioMergeTool);
