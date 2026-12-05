import { Combine, Copy, FileImage, FilePlus2, Files, ImagePlus, PanelsTopLeft, Pencil, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Button } from '../../../components/ui/button';
import { OptionField, type OptionTipText } from '../../../components/ui/option-tip';
import { Select, SelectOption } from '../../../components/ui/select';
import type { ToolDefinition } from '../../core/contracts';
import { CategoryRegistry } from '../../core/registry';
import type { RasterOptions } from '../../workers/pdf/types';
import type { CompressionOptions } from './compression';
import type { DocumentOperation, SecurityRequest } from './document-operations';
import { a4, defaultImageLayout, letter, parseRanges, splitGroups, type ImageLayout } from './layout';
import type { PageOperation, PdfPageOperation, PageRef } from './pages';
import type { PdfMetadata } from './metadata';
import type { DraftStamp } from './stamps';
import { compressTool, metadataTool, protectTool, unlockTool } from './document-tools';
import { numberTool, watermarkTool } from './stamp-tools';
import { convertPdfTool, ocrTool } from './text-tools';
import type { ConversionOptions, OcrOptions } from './ocr-convert';
import { pdfOptionTips } from './option-tips';

interface OpenDocument {
  id: string;
  name: string;
  image: boolean;
  primary?: string;
  pages: readonly PageRef[];
}

export interface PdfToolContext {
  activeId: string;
  pages: readonly PageRef[];
  selected: readonly PageRef[];
  documents: readonly OpenDocument[];
  mobile: boolean;
  canRender: boolean;
  pageIndex?: number;
  onDraftStamp?: (stamp: DraftStamp | undefined) => void;
  prepareImage?: (blob: Blob, removeBackground: boolean) => Promise<{ image: Blob }>;
  originalBytes?: number;
  compressionSource?: Blob;
  metadata?: PdfMetadata | null;
  metadataError?: string;
  encrypted?: boolean;
  requestUnlock?: () => void;
}

type ToolResult =
  | { kind: 'edit'; operation: PdfPageOperation | DocumentOperation; target?: string; message: string }
  | { kind: 'document'; name: string; pages: readonly PageRef[]; primary?: string }
  | { kind: 'output'; groups: number[][]; archive?: boolean; raster?: RasterOptions; suffix?: string }
  | { kind: 'compression'; options: CompressionOptions }
  | { kind: 'ocr'; options: OcrOptions }
  | { kind: 'conversion'; options: ConversionOptions }
  | { kind: 'security'; request: SecurityRequest };

interface PdfToolState extends PdfToolContext { result?: ToolResult }
export type PdfTool<Options> = ToolDefinition<PdfToolState, Options, PdfToolState, PdfToolContext>;

function fieldValue(input: unknown) {
  return (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
}

function choice<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback;
}

function Choice({ tip, ...props }: ComponentProps<typeof Select> & { tip: OptionTipText }) {
  return <OptionField className="field pdf-field" tip={tip}><Select {...props} /></OptionField>;
}

const ids = (pages: readonly PageRef[]) => pages.map(page => page.id);
const withNewIds = (pages: readonly PageRef[]) => pages.map(page => ({ ...page, id: crypto.randomUUID() }));
const countLabel = (count: number) => `${count} ${count === 1 ? 'page' : 'pages'}`;

const organizeActions = [
  { action: 'rotateLeft', label: 'Rotate left', icon: RotateCcw, keys: 'Shift+R', title: 'Rotate left (Shift+R)' },
  { action: 'rotateRight', label: 'Rotate right', icon: RotateCw, keys: 'R', title: 'Rotate right (R)' },
  { action: 'delete', label: 'Delete', icon: Trash2, keys: 'Delete Backspace', title: 'Delete (Delete or Backspace)' },
  { action: 'duplicate', label: 'Duplicate', icon: Copy, keys: 'Control+D Meta+D', title: 'Duplicate (Ctrl/⌘ D)' },
  { action: 'blank', label: 'Insert blank page', icon: FilePlus2, keys: undefined, title: 'Insert a blank A4 page after the selection' },
] as const;
export type OrganizeAction = typeof organizeActions[number]['action'];
interface OrganizeOptions { action: OrganizeAction }

const organize: PdfTool<OrganizeOptions> = {
  id: 'organize', name: 'Organize', category: 'pdf', icon: PanelsTopLeft, actionLabel: false,
  description: 'Reorder, rotate, add, or remove pages.',
  defaultOptions: { action: 'rotateRight' },
  parseOptions(value) {
    return { action: choice(fieldValue(value).action, organizeActions.map(item => item.action), 'rotateRight') };
  },
  getApplyError({ action }, { selected, pages }) {
    if (!selected.length) return 'Select pages to edit';
    if (action === 'delete' && selected.length === pages.length) return 'Keep at least one page in the PDF.';
  },
  OptionsPanel({ context, onApply }) {
    const message = organize.getApplyError?.({ action: 'delete' }, context);
    return <div className="option-fields">
      <h4>Page actions</h4>
      <div className="pdf-actions pdf-organize-actions" role="group" aria-label="Edit selected pages">
        {organizeActions.map(({ action, label, icon: Icon, keys, title }) => (
          <Button key={action} type="button" variant="outline" size="sm" title={title} aria-keyshortcuts={keys}
            data-tone={action === 'delete' ? 'danger' : undefined}
            disabledReason={organize.getApplyError?.({ action }, context)} onClick={() => onApply({ action })}>
            <Icon aria-hidden /> {label}
          </Button>
        ))}
      </div>
      {message && <p className="section-note">{message}</p>}
    </div>;
  },
  async apply(state, { action }) {
    const selected = ids(state.selected);
    let operation: PageOperation;
    let message: string;
    if (action === 'delete') {
      operation = { kind: 'delete', ids: selected };
      message = `Deleted ${countLabel(selected.length)}.`;
    } else if (action === 'duplicate') {
      operation = { kind: 'duplicate', ids: selected, newIds: selected.map(() => crypto.randomUUID()) };
      message = `Duplicated ${countLabel(selected.length)}.`;
    } else if (action === 'blank') {
      operation = { kind: 'insert', after: selected.at(-1), pages: [{ kind: 'blank', id: crypto.randomUUID(), rotation: 0, size: a4 }] };
      message = 'Inserted a blank page.';
    } else {
      operation = { kind: 'rotate', ids: selected, clockwise: action === 'rotateLeft' ? -90 : 90 };
      message = `Rotated ${countLabel(selected.length)}.`;
    }
    return { ...state, result: { kind: 'edit', operation, message } };
  },
};

const merge: PdfTool<{ target: string }> = {
  id: 'merge', name: 'Merge', category: 'pdf', icon: Combine, actionLabel: 'Merge PDFs',
  description: 'Combine open PDFs or copy selected pages into another file.',
  defaultOptions: { target: '' },
  parseOptions(value) {
    const { target } = fieldValue(value);
    return { target: typeof target === 'string' ? target : '' };
  },
  getApplyError({ target }, context) {
    const pdfs = context.documents.filter(file => !file.image);
    if (target) {
      if (!pdfs.some(file => file.id === target && file.id !== context.activeId)) return 'Choose another open PDF.';
      if (!context.selected.length) return 'Select pages to insert.';
    } else if (pdfs.length < 2) return 'Open at least two PDFs to merge.';
  },
  OptionsPanel({ value, context, onChange }) {
    const message = merge.getApplyError?.(value, context);
    return <div className="option-fields">
      <Choice tip={pdfOptionTips.merge.destination} value={value.target} onValueChange={selection => onChange({ target: selection })}>
        <SelectOption value="">New PDF in Files order</SelectOption>
        {context.documents.filter(file => file.id !== context.activeId && !file.image).map(file =>
          <SelectOption value={file.id} key={file.id}>Append selected pages to {file.name}</SelectOption>)}
      </Choice>
      <p className="section-note">{message ?? (value.target ? 'Selected pages will be copied to the end.' : 'Drag files to change the merge order.')}</p>
    </div>;
  },
  async apply(state, { target }) {
    const files = state.documents.filter(file => !file.image);
    return { ...state, result: target
      ? { kind: 'edit', target, operation: { kind: 'insert', pages: withNewIds(state.selected) }, message: `Inserted ${countLabel(state.selected.length)}.` }
      : { kind: 'document', name: 'Merged', pages: withNewIds(files.flatMap(file => file.pages)), primary: files[0]?.primary } };
  },
};

const splitModes = ['selected', 'extract-ranges', 'split-ranges', 'every', 'each'] as const;
interface SplitOptions { mode: typeof splitModes[number]; ranges: string; every: number }

function outputGroups({ mode, ranges, every }: SplitOptions, { pages, selected }: PdfToolContext) {
  if (mode === 'selected') {
    if (!selected.length) throw new Error('Select pages to extract.');
    return [selected.map(page => pages.indexOf(page))];
  }
  if (mode === 'each' || mode === 'every') return splitGroups(pages.length, mode === 'each' ? 1 : every);
  const groups = parseRanges(ranges, pages.length);
  return mode === 'extract-ranges' ? [groups.flat()] : groups;
}

const split: PdfTool<SplitOptions> = {
  id: 'split', name: 'Split / extract', category: 'pdf', icon: Files, actionLabel: 'Export split or extract',
  description: 'Extract selected pages or split a document into smaller PDFs.',
  defaultOptions: { mode: 'selected', ranges: '', every: 2 },
  parseOptions(value) {
    const { mode, ranges, every } = fieldValue(value);
    return { mode: choice(mode, splitModes, 'selected'), ranges: typeof ranges === 'string' ? ranges : '', every: typeof every === 'number' ? every : 2 };
  },
  getApplyError(value, context) {
    try { outputGroups(value, context); } catch (error) { return (error as Error).message; }
  },
  OptionsPanel({ value, onChange, context }) {
    const message = split.getApplyError?.(value, context);
    return <div className="option-fields">
      <Choice tip={pdfOptionTips.split.method} value={value.mode} onValueChange={selection => onChange({ ...value, mode: selection as SplitOptions['mode'] })}>
        <SelectOption value="selected">Extract selected pages</SelectOption>
        <SelectOption value="extract-ranges">Extract ranges into one PDF</SelectOption>
        <SelectOption value="split-ranges">Split by ranges</SelectOption>
        <SelectOption value="every">Split every N pages</SelectOption>
        <SelectOption value="each">One PDF per page (ZIP)</SelectOption>
      </Choice>
      {(value.mode === 'extract-ranges' || value.mode === 'split-ranges') && <OptionField className="field pdf-field" tip={pdfOptionTips.split.ranges}>
        <input value={value.ranges} placeholder="1-3, 5, 8-10" onChange={event => onChange({ ...value, ranges: event.target.value })} />
      </OptionField>}
      {value.mode === 'every' && <OptionField className="field pdf-field" tip={pdfOptionTips.split.every}>
        <input type="number" min={1} value={value.every || ''} onChange={event => onChange({ ...value, every: Number(event.target.value) })} />
      </OptionField>}
      {message && <p className="section-note">{message}</p>}
    </div>;
  },
  async apply(state, options) {
    const archive = options.mode === 'each' || options.mode === 'every' || options.mode === 'split-ranges';
    return { ...state, result: { kind: 'output', groups: outputGroups(options, state), archive, suffix: archive ? '-split' : '-extracted' } };
  },
};

const imageModes = ['new', 'append', 'selected'] as const;
interface ImageOptions extends ImageLayout { mode: typeof imageModes[number] }

const imageInput = (context: PdfToolContext) => context.documents.filter(file => file.image).flatMap(file => file.pages.filter(page => page.kind === 'image'));

const images: PdfTool<ImageOptions> = {
  id: 'images', name: 'Images to PDF', category: 'pdf', icon: ImagePlus, actionLabel: 'Apply image layout',
  description: 'Arrange images on PDF pages.',
  defaultOptions: { ...defaultImageLayout, mode: 'new' },
  parseOptions(value) {
    const { mode, size, orientation, margin } = fieldValue(value);
    return {
      mode: choice(mode, imageModes, 'new'), size: choice(size, ['fit', 'a4', 'letter'], 'fit'),
      orientation: choice(orientation, ['auto', 'portrait', 'landscape'], 'auto'),
      margin: typeof margin === 'number' ? margin : 0,
    };
  },
  getApplyError({ mode, margin }, context) {
    if (margin < 0 || margin > 144 || !Number.isFinite(margin)) return 'Use margins between 0 and 144 points.';
    if (mode === 'selected') {
      if (!context.selected.some(page => page.kind === 'image')) return 'Select an image page.';
    } else if (!imageInput(context).length) return 'Add images to the Files strip first.';
  },
  OptionsPanel({ value, context, onChange }) {
    const message = images.getApplyError?.(value, context);
    return <div className="option-fields">
      <Choice tip={pdfOptionTips.images.pages} value={value.mode} onValueChange={selection => onChange({ ...value, mode: selection as ImageOptions['mode'] })}>
        <SelectOption value="new">New PDF from open images</SelectOption>
        <SelectOption value="append">Add open images to this PDF</SelectOption>
        <SelectOption value="selected">Update selected image pages</SelectOption>
      </Choice>
      <Choice tip={pdfOptionTips.images.size} value={value.size} onValueChange={selection => onChange({ ...value, size: selection as ImageLayout['size'] })}>
        <SelectOption value="fit">Fit image</SelectOption><SelectOption value="a4">A4</SelectOption><SelectOption value="letter">Letter</SelectOption>
      </Choice>
      <Choice tip={pdfOptionTips.images.orientation} value={value.orientation} onValueChange={selection => onChange({ ...value, orientation: selection as ImageLayout['orientation'] })}>
        <SelectOption value="auto">Auto</SelectOption><SelectOption value="portrait">Portrait</SelectOption><SelectOption value="landscape">Landscape</SelectOption>
      </Choice>
      <OptionField className="field pdf-field" tip={pdfOptionTips.images.margin}>
        <input type="number" min={0} max={144} step="any" value={value.margin} onChange={event => onChange({ ...value, margin: Number(event.target.value) })} />
      </OptionField>
      {message && <p className="section-note">{message}</p>}
    </div>;
  },
  async apply(state, { mode, ...layout }) {
    if (mode === 'selected') return { ...state, result: { kind: 'edit', operation: { kind: 'layout', ids: ids(state.selected), layout }, message: 'Updated image page layout.' } };
    const pages = withNewIds(imageInput(state).map(page => ({ ...page, layout })));
    return { ...state, result: mode === 'append'
      ? { kind: 'edit', operation: { kind: 'insert', pages }, message: `Added ${countLabel(pages.length)}.` }
      : { kind: 'document', name: 'Images', pages } };
  },
};

const raster: PdfTool<RasterOptions> = {
  id: 'page-images', name: 'PDF to images', category: 'pdf', icon: FileImage, actionLabel: 'Export page images',
  description: 'Save PDF pages as image files at your chosen resolution.',
  defaultOptions: { format: 'png', dpi: 150 },
  parseOptions(value) {
    const { format, dpi } = fieldValue(value);
    return { format: choice(format, ['png', 'jpeg', 'webp'], 'png'), dpi: dpi === 72 || dpi === 300 ? dpi : 150 };
  },
  getApplyError(_value, { selected, canRender }) {
    if (!canRender) return 'Open this PDF in another browser to export page images.';
    if (!selected.length) return 'Select at least one page.';
  },
  OptionsPanel({ value, context, onChange }) {
    return <div className="option-fields">
      <Choice tip={pdfOptionTips['page-images'].format} value={value.format} onValueChange={selection => onChange({ ...value, format: selection as RasterOptions['format'] })}>
        <SelectOption value="png">PNG</SelectOption><SelectOption value="jpeg">JPG</SelectOption><SelectOption value="webp">WebP</SelectOption>
      </Choice>
      <Choice tip={pdfOptionTips['page-images'].dpi} value={value.dpi} onValueChange={selection => onChange({ ...value, dpi: Number(selection) as RasterOptions['dpi'] })}>
        <SelectOption value={72}>72</SelectOption><SelectOption value={150}>150</SelectOption><SelectOption value={300}>300</SelectOption>
      </Choice>
      <p className="section-note">{context.canRender
        ? context.selected.length > 1 ? 'Multiple page images download as a ZIP.' : 'Choose the pages to export in Preview.'
        : 'Open this PDF in another browser to export page images.'}
        {context.mobile && ' Mobile limits each image to 16 MP and 8,192 pixels per side.'}</p>
    </div>;
  },
  async apply(state, raster) {
    return { ...state, result: { kind: 'output', groups: state.selected.map(page => [state.pages.indexOf(page)]), raster } };
  },
};

const editPdf: PdfTool<null> = {
  id: 'edit', name: 'Edit', category: 'pdf', icon: Pencil, actionLabel: false,
  description: 'Add text, fill forms, annotate, and sign pages in the PDF editor.',
  defaultOptions: null,
  parseOptions: () => null,
  OptionsPanel: () => <Button type="button" variant="outline">Open PDF editor</Button>,
  async apply(state) { return state; },
};

export const pdfTools = new CategoryRegistry<PdfToolState, PdfToolContext>('pdf');
pdfTools.register(organize);
pdfTools.register(editPdf);
pdfTools.register(merge);
pdfTools.register(split);
pdfTools.register(ocrTool);
pdfTools.register(convertPdfTool);
pdfTools.register(images);
pdfTools.register(raster);
pdfTools.register(protectTool);
pdfTools.register(unlockTool);
pdfTools.register(watermarkTool);
pdfTools.register(metadataTool);
pdfTools.register(compressTool);
pdfTools.register(numberTool);
