import type { EditCommand, ToolProgress } from '../../core/contracts';
import type { CompressionOptions } from '../../tools/pdf/compression';
import type { SecurityRequest } from '../../tools/pdf/document-operations';
import type { FormSpot } from '../../tools/pdf/form-spots';
import type { PageSize } from '../../tools/pdf/layout';
import type { Matrix } from '../../tools/pdf/overlay';
import type { PageRef } from '../../tools/pdf/pages';
import type { PdfMetadata } from '../../tools/pdf/metadata';
import type { ConversionOptions, OcrOptions } from '../../tools/pdf/ocr-convert';
import type { OcrResult } from './ocr';

export interface PdfDetails {
  count: number;
  version?: string;
  encrypted: boolean;
  forms: boolean;
  title?: string;
  author?: string;
  producer?: string;
}

export type IntakeResult =
  | { kind: 'pdf'; details: PdfDetails; unlocked?: Blob; canRender: boolean }
  | { kind: 'image'; thumbnail?: Blob; canRender: boolean }
  | { kind: 'password'; incorrect: boolean };

export interface PreviewResult {
  blob: Blob;
  size: PageSize;
  transform: Matrix;
}

export type WorkerPreview = PreviewResult | (Omit<PreviewResult, 'blob'> & {
  pixels: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
});

export interface PdfEditExportOptions { editableHighlights?: boolean; flattenFields?: boolean; mobile?: boolean }

export type RasterOptions = { format: 'png' | 'jpeg' | 'webp'; dpi: 72 | 150 | 300 };
export type Sources = Readonly<Record<string, Blob>>;
export type PdfSourceSizes = Readonly<Record<string, { size: number; pages: number }>>;

export interface ExportRequest extends PdfEditExportOptions {
  sources: Sources;
  baseName: string;
  primary?: string;
  strip: boolean;
  initial: readonly PageRef[];
  commands: readonly EditCommand[];
  groups: readonly (readonly number[])[];
  archive?: boolean;
  originalPdf?: Blob;
  compression?: CompressionOptions;
  security?: SecurityRequest;
  raster?: RasterOptions & { mobile: boolean; pageNumbers: number[] };
}

export interface ExportResult {
  blob: Blob;
  name: string;
  limited?: boolean;
  compression?: { before: number; after: number };
}

export interface PdfZipResult extends ExportResult {
  files: { index: number; bytes: number }[];
  failures: string[];
}

export type ReportPdfProgress = (progress: ToolProgress) => void;
export type ProcessPdf = (blob: Blob) => Promise<Blob>;
export type PdfTextOperation = { kind: 'ocr'; options: OcrOptions } | { kind: 'conversion'; options: ConversionOptions };
export type PdfTextResult = { kind: 'ocr'; result: OcrResult; download?: Blob } |
  { kind: 'conversion'; blob?: Blob; missingPages: number[]; limited?: boolean };

export interface PdfWorkerApi {
  inspect(id: string, file: File, kind: 'pdf' | 'image', password: string | undefined, mobile: boolean,
    report: ReportPdfProgress): Promise<IntakeResult>;
  preview(ref: PageRef, blob: Blob | undefined, edge: number, mobile: boolean, includeEdits?: boolean): Promise<WorkerPreview>;
  size(ref: PageRef, blob: Blob | undefined, mobile: boolean): Promise<PageSize>;
  estimate(documents: readonly (readonly PageRef[])[], sources: PdfSourceSizes): Promise<number[]>;
  prepareImage(blob: Blob, removeBackground: boolean): Promise<{ image: Blob; size: PageSize }>;
  sanitizeEditorPdf(blob: Blob, pages: readonly number[]): Promise<Blob>;
  setFormSpotSource(blob: Blob): Promise<void>;
  formSpots(index: number): Promise<FormSpot[]>;
  estimateCompression(blob: Blob, options: readonly CompressionOptions[], report: (index: number, bytes?: number) => void): Promise<void>;
  metadata(blob: Blob): Promise<PdfMetadata>;
  retain(ids: string[]): Promise<void>;
  export(request: ExportRequest, report: ReportPdfProgress, processPdf?: ProcessPdf): Promise<ExportResult>;
  exportZip(requests: readonly ExportRequest[], report: ReportPdfProgress, processPdf?: ProcessPdf): Promise<PdfZipResult>;
  processText(request: ExportRequest, operation: PdfTextOperation, report: ReportPdfProgress, processPdf?: ProcessPdf): Promise<PdfTextResult>;
}
