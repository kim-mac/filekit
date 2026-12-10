import { CategoryRegistry } from '../../core/registry';
import type { ImageToolContext } from './context';
import { blurTool } from './blur';
import { beautifyTool } from './beautify';
import { upscaleTool } from './upscale';
import { convertTool } from './convert';
import { compressTool } from './compress';
import { cropTool } from './crop';
import { imageOcrTool } from './ocr';
import { removeBackgroundTool } from './remove-background';
import { resizeTool } from './resize';
import { textTool } from './text';
import { markupTool } from './markup';
import type { ImageState } from './formats';

export const imageTools = new CategoryRegistry<ImageState, ImageToolContext>('image');

imageTools.register(resizeTool);
imageTools.register(cropTool);
imageTools.register(blurTool);
imageTools.register(removeBackgroundTool);
imageTools.register(upscaleTool);
imageTools.register(compressTool);
imageTools.register(imageOcrTool);
imageTools.register(beautifyTool);
imageTools.register(textTool);
imageTools.register(markupTool);
imageTools.register(convertTool, { visible: false });
