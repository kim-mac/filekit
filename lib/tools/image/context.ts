import type { EditCommand, ToolProgress } from '../../core/contracts';
import type { ImageAIResults } from './ai-results';
import type { SizeEstimator } from '../../../components/workspace/output-estimate';
import type { ResolvedOutput } from './formats';
import type { Size } from './geometry';
import type { UpscaleQuality } from './upscale-options';
import type { EditStack } from '../../core/edit-stack';
import type { ImageRequest } from '../../workers/image/types';
import type { InputFormat } from './formats';
import type { BeautifyOptions } from './beautify-options';

export interface CompressionFile extends ImageRequest {
  readonly stack: EditStack;
  readonly format: InputFormat;
  readonly pixels: number;
  readonly hasAlpha: boolean;
}

export interface ImageToolContext {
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
  readonly renderDraft: (command: EditCommand) => Promise<ImageData | undefined>;
  readonly previewTarget: HTMLElement | null;
  readonly resumeDrawing?: () => void;
  readonly setDraftSize: (size?: Size) => void;
  readonly disabled: boolean;
  readonly mobile?: boolean;
  readonly beautifyHistory?: boolean;
  readonly setBeautifyDraft?: (value?: BeautifyOptions) => void;
  readonly backgroundSource?: (signal: AbortSignal, report: (update: ToolProgress) => void) => Promise<Blob>;
  readonly compressionFiles?: readonly CompressionFile[];
  readonly compressionPending?: boolean;
}
