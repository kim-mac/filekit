import type { Dispatch, SetStateAction } from 'react';
import type { EditCommand, ToolProgress } from '../../core/contracts';
import type { ImageAIResults } from './ai-results';
import type { SizeEstimator } from '../../../components/workspace/output-estimate';
import type { ResolvedOutput } from './formats';
import type { Size } from './geometry';
import type { UpscaleQuality } from './upscale-options';
import type { EditStack } from '../../core/edit-stack';
import type { ImageRequest } from '../../workers/image/types';
import type { InputFormat } from './formats';
import type { BeautifyImage, BeautifyImagePreview, BeautifyOptions } from './beautify-options';
import type { ImageOcrState } from './ocr-state';
import type { TextFont, TextShape, TextShapeStyle } from './text-options';
import type { MarkupKind } from './markup-options';
import type { WatermarkDraftResult } from '../../workers/image/types';
import type { WatermarkLogo, WatermarkOptions } from './watermark-options';

export interface CompressionFile extends ImageRequest {
  readonly stack: EditStack;
  readonly format: InputFormat;
  readonly pixels: number;
  readonly hasAlpha: boolean;
}

export interface OcrFile extends ImageRequest {
  readonly stack: EditStack;
}

export interface ImageToolContext {
  convertPanel?: import('react').ReactNode;
  composition?: {
    kind: 'combine' | 'favicon';
    ids: string[];
    hasHidden: boolean;
    settings: import('./composition').Settings;
    change: (settings: import('./composition').Settings) => void;
    layout?: import('./geometry').Size & { capped: boolean };
    icons?: Blob[];
    error?: string;
  };
  readonly original?: File;
  readonly editKey: string;
  readonly aiResults: ImageAIResults;
  readonly releaseImageMemory: () => Promise<void> | undefined;
  readonly output: ResolvedOutput;
  readonly estimator: SizeEstimator;
  readonly size: Size;
  readonly exportMaxEdge?: number;
  readonly previewUrl?: string;
  readonly previewBlob?: Blob;
  readonly upscale?: UpscaleQuality;
  readonly preparePreview: (command: EditCommand, signal: AbortSignal, report: (update: ToolProgress) => void) => Promise<void>;
  readonly renderDraft: (command?: EditCommand) => Promise<ImageData | undefined>;
  readonly previewTarget: HTMLElement | null;
  readonly adjustPreviewTarget?: HTMLElement | null;
  readonly setAdjustPreview?: (active: boolean) => void;
  readonly resumeDrawing?: () => void;
  readonly setDraftSize: (size?: Size) => void;
  readonly disabled: boolean;
  readonly mobile?: boolean;
  readonly beautifyHistory?: boolean;
  readonly setBeautifyDraft?: (value?: BeautifyOptions) => void;
  readonly prepareBeautifyImage?: (image: BeautifyImage) => Promise<BeautifyImagePreview>;
  readonly backgroundSource?: (signal: AbortSignal, report: (update: ToolProgress) => void) => Promise<Blob>;
  readonly compressionFiles?: readonly CompressionFile[];
  readonly compressionPending?: boolean;
  readonly ocrFiles?: readonly OcrFile[];
  readonly ocrPending?: boolean;
  readonly ocrSelection?: { readonly id: string; readonly name: string };
  readonly ocrState: ImageOcrState;
  readonly setOcrState: Dispatch<SetStateAction<ImageOcrState>>;
  readonly shapeText?: (style: TextShapeStyle) => Promise<TextShape>;
  readonly textFonts?: readonly TextFont[];
  readonly addTextFont?: (font: TextFont) => void;
  readonly textRevision?: EditStack;
  readonly markupKind?: MarkupKind;
  readonly watermark?: {
    readonly count: number;
    readonly revision: EditStack;
    readonly previewTarget?: Element | null;
    readonly renderDraft: (options: WatermarkOptions) => Promise<WatermarkDraftResult | undefined>;
    readonly refreshPreview: () => void;
    readonly prepareLogo: (file: File) => Promise<WatermarkLogo>;
    readonly change: (options: WatermarkOptions, logoChanged?: boolean) => void;
    readonly reset: () => void;
  };
}
