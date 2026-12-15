import type { EditCommand, ModelDownload, ToolProgress } from '../../core/contracts';
import type { UpscaleQuality } from '../../tools/image/upscale-options';
import type { ConvertOptions, InputFormat, ResolvedOutput } from '../../tools/image/formats';
import type { SourceMapping } from '../upscale/matte';
import type { ImageDetails } from './metadata';
import type { CompressionOptions } from '../../tools/image/compress-options';
import type { Bounds, Size } from '../../tools/image/geometry';
import type { ImageOcrResult, OcrLanguage } from '../../tools/image/ocr-options';
import type { BeautifyImage, BeautifyImagePreview, BeautifyOptions } from '../../tools/image/beautify-options';
import type { TextBox, TextShape, TextShapeStyle } from '../../tools/image/text-options';
import type { WatermarkLogo, WatermarkOptions } from '../../tools/image/watermark-options';

export interface ImageRequest {
  readonly id: string;
  readonly original: File;
  readonly baseName?: string;
  readonly commands: readonly EditCommand[];
}

export interface PreviewRequest extends ImageRequest {
  readonly maxEdge?: number;
  readonly cache?: boolean;
  readonly thumbnail?: boolean;
}

export interface ImageExportRequest extends ImageRequest {
  readonly format?: 'png';
  readonly output?: ConvertOptions;
}

export interface BeautifyDraftRequest extends Pick<ImageRequest, 'id' | 'commands'> {
  readonly size: Size;
  readonly options: BeautifyOptions;
}

export interface BeautifyDraftResult {
  readonly blob: Blob;
  readonly hasAlpha: boolean;
}

export interface WatermarkDraftRequest extends Pick<ImageRequest, 'id' | 'commands'> {
  readonly options: WatermarkOptions;
}

export interface WatermarkDraftResult {
  readonly frame: ImageData;
  readonly bounds?: TextBox;
}

export interface ComparisonRequest extends Pick<ImageRequest, 'id' | 'original'> {
  readonly mapping: SourceMapping;
}

export interface ImageInfo {
  readonly format: InputFormat;
  readonly width: number;
  readonly height: number;
  readonly hasAlpha: boolean;
  readonly details?: ImageDetails;
  readonly strippedBytes?: number;
  readonly upscale?: UpscaleQuality;
  readonly exportMaxEdge?: number;
  readonly output: ResolvedOutput;
  readonly conversion: ConvertOptions;
}

export interface PreviewResult {
  readonly blob: Blob;
  readonly info: ImageInfo;
  readonly mapping: SourceMapping;
  readonly thumbnail?: Blob;
}

export interface ImageExport {
  readonly blob: Blob;
  readonly name: string;
}

export interface CompressionRequest extends ImageRequest {
  readonly options: CompressionOptions;
  readonly mobile: boolean;
}

export interface CompressionResult extends Size, ImageExport {
  readonly format: InputFormat;
  readonly baseline?: { readonly bytes: number; readonly edited: boolean };
  readonly alreadyOptimized: boolean;
  readonly targetMissed: boolean;
  readonly metadataUnavailable: boolean;
  readonly firstFrameOnly: boolean;
}

export interface CompressionReferenceRequest extends ImageRequest {
  readonly size: Size;
}

export interface FileFailure {
  readonly id: string;
  readonly message: string;
}

export interface ZipResult {
  readonly blob: Blob | null;
  readonly failures: readonly FileFailure[];
  readonly count: number;
}

export type ImageStage = 'Decoding' | 'Rendering preview' | 'Applying edits' | 'Upscaling' | 'Encoding' | 'Packaging';

export interface ImageProgress {
  readonly stage: ImageStage;
  readonly detail?: string;
  readonly download?: ModelDownload;
  readonly tiles?: { readonly done: number; readonly total: number };
  readonly id: string;
  readonly index: number;
  readonly total: number;
}

export type ProgressCallback = (progress: ImageProgress) => void;

export interface ImageOcrRequest {
  readonly files: readonly (ImageRequest & { readonly area?: Bounds })[];
  readonly languages: readonly OcrLanguage[];
  readonly mobile: boolean;
}

export type ImageOcrOutcome = { readonly id: string } & (
  { readonly result: ImageOcrResult; readonly error?: never } |
  { readonly result?: never; readonly error: string }
);

export type OcrProgress = ToolProgress & { readonly file?: { readonly index: number; readonly total: number } };

export interface ImageWorkerApi {
  encodeSvgPixels(frame: ImageData): Promise<Blob>;
  renderSocial(request: import('./social').SocialRequest, progress: ProgressCallback): Promise<ImageExport>;
  compose(request: import('./composition').CompositionRequest, progress: ProgressCallback): Promise<ImageExport & { icons?: Blob[] }>;
  retainPreview(id: string): void;
  releaseFullPreview(): void;
  renderDraft(request: Pick<ImageRequest, 'id' | 'commands'>): Promise<ImageData | undefined>;
  renderBeautifyDraft(request: BeautifyDraftRequest): Promise<BeautifyDraftResult | undefined>;
  prepareBeautifyImage(image: BeautifyImage): Promise<BeautifyImagePreview>;
  renderWatermarkDraft(request: WatermarkDraftRequest): Promise<WatermarkDraftResult | undefined>;
  prepareWatermarkLogo(file: File): Promise<WatermarkLogo>;
  shapeText(style: TextShapeStyle): Promise<TextShape>;
  renderPreview(request: PreviewRequest, onProgress: ProgressCallback): Promise<PreviewResult>;
  renderComparison(request: ComparisonRequest): Promise<Blob>;
  exportImage(request: ImageExportRequest, onProgress: ProgressCallback): Promise<ImageExport>;
  prepareAdjustment(request: ImageRequest, onProgress: ProgressCallback): Promise<void>;
  exportZip(requests: readonly ImageExportRequest[], onProgress: ProgressCallback): Promise<ZipResult>;
  compressImage(request: CompressionRequest, onProgress: ProgressCallback): Promise<CompressionResult>;
  compressionReference(request: CompressionReferenceRequest, onProgress: ProgressCallback): Promise<Blob>;
  zipCompressed(files: readonly ImageExport[], onProgress: ProgressCallback): Promise<Blob>;
  recognizeImages(request: ImageOcrRequest, onProgress: (update: OcrProgress) => void): Promise<ImageOcrOutcome[]>;
}
