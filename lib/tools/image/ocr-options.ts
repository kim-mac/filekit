import { ocrLanguages } from '../pdf/ocr-convert';
import type { Bounds } from './geometry';

export type OcrLanguage = keyof typeof ocrLanguages;

export interface ImageOcrOptions {
  readonly languages: readonly OcrLanguage[];
  readonly area: 'whole' | 'selection';
  readonly keepLineBreaks: boolean;
}

export interface ImageOcrLine {
  readonly text: string;
  readonly bounds: Bounds;
}

export interface ImageOcrResult {
  readonly paragraphs: readonly (readonly ImageOcrLine[])[];
  readonly confidence: number;
}

export const defaultImageOcrOptions: ImageOcrOptions = { languages: ['eng'], area: 'whole', keepLineBreaks: true };

export function parseOcrLanguages(value: unknown): OcrLanguage[] {
  return Array.isArray(value) ? [...new Set(value.filter((code): code is OcrLanguage =>
    typeof code === 'string' && Object.hasOwn(ocrLanguages, code)))] : [];
}

export function formatOcrText(paragraphs: readonly (readonly string[])[], keepLineBreaks: boolean) {
  let text = '';
  const ranges: { start: number; end: number }[] = [];
  for (const paragraph of paragraphs) {
    if (text) text += '\n\n';
    for (const [index, line] of paragraph.entries()) {
      if (index) text += keepLineBreaks ? '\n' : ' ';
      const start = text.length;
      text += line;
      ranges.push({ start, end: text.length });
    }
  }
  return { text, ranges };
}
