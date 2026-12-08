import type { ImageOcrOutcome } from '../../workers/image/types';
import type { OcrFile } from './context';
import type { Bounds } from './geometry';
import { defaultImageOcrOptions, type ImageOcrOptions } from './ocr-options';

export interface OcrSource {
  readonly file: OcrFile;
  readonly area: Bounds;
  readonly languages: string;
}

export type SavedOcrResult = OcrSource & ImageOcrOutcome & { readonly edited?: string };

export interface ImageOcrState {
  readonly area: ImageOcrOptions['area'];
  readonly keepLines: boolean;
  readonly areas: ReadonlyMap<string, Bounds>;
  readonly records: ReadonlyMap<string, SavedOcrResult>;
}

export function createImageOcrState(): ImageOcrState {
  return {
    area: defaultImageOcrOptions.area, keepLines: defaultImageOcrOptions.keepLineBreaks,
    areas: new Map(), records: new Map(),
  };
}
