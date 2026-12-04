import { pdfOptionTips } from './option-tips';
import { Hash, Stamp as StampIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Notice } from '../../../components/ui/notice';
import { DisabledOptions } from '../../../components/ui/control-hint';
import type { PdfTool, PdfToolContext } from './index';
import { Checkbox, Choice, Field, Numeric } from './optimize-fields';
import { fontFaces, textFonts } from './overlay';
import {
  defaultNumbering, defaultWatermark, numberFormats, numberStamps, pageScopes, parseNumbering, parseWatermark, positions, watermarkStamps,
  type NumberingOptions, type StampOperation, type WatermarkOptions,
} from './stamps';

const fonts = Object.fromEntries(textFonts.map(id => [id, fontFaces[id].label]));
const watermarkPositions = { center: 'Center', tiled: 'Tiled', ...positions };

function useStampPreview<Value>(value: Value, context: PdfToolContext,
  operation: (pages: PdfToolContext['pages'], options: Value) => StampOperation, valid: boolean) {
  const { pages, pageIndex = 0, onDraftStamp } = context;
  useEffect(() => {
    const id = pages[pageIndex]?.id;
    const result = id && valid ? operation(pages, value) : undefined;
    onDraftStamp?.(result ? { pageId: id, kind: result.stampKind, stamp: result.entries.find(entry => entry.id === id)?.stamp } : undefined);
    return () => onDraftStamp?.(undefined);
  }, [onDraftStamp, pageIndex, operation, pages, valid, value]);
}

function validateWatermark(value: WatermarkOptions, { pages }: PdfToolContext) {
  if (value.mode === 'text' && !value.text.trim()) return 'Enter watermark text.';
  if (value.mode === 'image' && !value.image) return 'Choose a watermark image.';
  try {
    if (!watermarkStamps(pages, value).entries.length) return 'Choose a page scope with at least one page.';
  } catch (error) {
    return (error as Error).message;
  }
}

function WatermarkPanel({ value, context, onChange }: {
  value: WatermarkOptions; context: PdfToolContext; onChange: (value: WatermarkOptions) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const job = useRef(0);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const problem = validateWatermark(value, context);
  const parsed = useMemo(() => parseWatermark(value), [value]);
  useStampPreview(parsed, context, watermarkStamps, !problem);
  useEffect(() => () => { job.current++; }, []);

  async function chooseImage(file: File) {
    if (!context.prepareImage) return;
    const id = ++job.current;
    setLoading(true);
    setError('');
    onChange({ ...value, image: undefined, imageName: undefined });
    try {
      const { image } = await context.prepareImage(file, false);
      if (job.current === id) latest.current.onChange({ ...latest.current.value, image, imageName: file.name });
    } catch {
      if (job.current === id) setError('Could not open this image. Choose a supported image file.');
    } finally {
      if (job.current === id) setLoading(false);
    }
  }

  return <div className="option-fields">
    <Choice tip={pdfOptionTips.watermark.type} choices={{ text: 'Text', image: 'Image' }} value={value.mode}
      onChange={mode => onChange({ ...value, mode: mode as WatermarkOptions['mode'] })} />
    <DisabledOptions reason={value.mode !== 'text' ? 'Choose a text watermark to set its text and font.' : undefined}>
      <Field tip={pdfOptionTips.watermark.text} value={value.text} maxLength={160} onChange={event => onChange({ ...value, text: event.target.value })} />
      <Choice tip={pdfOptionTips.watermark.font} value={value.font} choices={fonts} onChange={font => onChange({ ...value, font: font as WatermarkOptions['font'] })} />
    </DisabledOptions>
    <DisabledOptions reason={value.mode !== 'image' ? 'Choose an image watermark to select an image.' : undefined}>
      <Field tip={pdfOptionTips.watermark.image} type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif,image/heic,image/heif,.heic,.heif"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void chooseImage(file);
        }} />
    </DisabledOptions>
    {value.mode === 'image' && <>
      {loading && <p className="section-note" role="status">Preparing watermark image…</p>}
      {value.imageName && <p className="section-note">{value.imageName}</p>}
      {error && <Notice variant="error">{error}</Notice>}
    </>}
    <div className="pdf-field-pair">
      <Numeric tip={value.mode === 'text' ? pdfOptionTips.watermark.size : pdfOptionTips.watermark.width} value={value.size} min={6} max={240}
        onChange={size => onChange({ ...value, size })} />
      <Numeric tip={pdfOptionTips.watermark.rotation} value={value.rotation} min={-180} max={180}
        onChange={rotation => onChange({ ...value, rotation })} />
    </div>
    <div className="pdf-field-pair">
      <Numeric tip={pdfOptionTips.watermark.opacity} value={value.opacity} min={1} max={100} onChange={opacity => onChange({ ...value, opacity })} />
      <DisabledOptions reason={value.mode !== 'text' ? 'Choose a text watermark to change its color.' : undefined}>
        <Field tip={pdfOptionTips.watermark.color} type="color" value={value.color}
          onChange={event => onChange({ ...value, color: event.target.value })} />
      </DisabledOptions>
    </div>
    <Choice tip={pdfOptionTips.watermark.position} value={value.position} choices={watermarkPositions}
      onChange={position => onChange({ ...value, position: position as WatermarkOptions['position'] })} />
    <Choice tip={pdfOptionTips.watermark.scope} value={value.scope} choices={pageScopes}
      onChange={scope => onChange({ ...value, scope: scope as WatermarkOptions['scope'] })} />
    <DisabledOptions reason={value.scope !== 'range' ? 'Choose a page range to enter page numbers.' : undefined}>
      <Field tip={pdfOptionTips.watermark.range} value={value.range} placeholder="1–3, 5"
        onChange={event => onChange({ ...value, range: event.target.value })} />
    </DisabledOptions>
    {problem && !(loading && value.mode === 'image') && <p className="section-note">{problem}</p>}
  </div>;
}

export const watermarkTool: PdfTool<WatermarkOptions> = {
  id: 'watermark', name: 'Watermark', category: 'pdf', icon: StampIcon, defaultOptions: defaultWatermark,
  description: 'Place a text or image watermark on PDF pages.',
  parseOptions: parseWatermark, getApplyError: validateWatermark, OptionsPanel: WatermarkPanel,
  async apply(state, options) {
    return { ...state, result: { kind: 'edit', operation: watermarkStamps(state.pages, options), message: 'Applied watermark.' } };
  },
};

export const numberTool: PdfTool<NumberingOptions> = {
  id: 'page-numbers', name: 'Page numbers', category: 'pdf', icon: Hash, defaultOptions: defaultNumbering,
  description: 'Add page numbers to the current document.',
  parseOptions: parseNumbering,
  getApplyError: (options, { pages }) => options.skipFirst && pages.length < 2 ? 'There are no pages left to number.' : undefined,
  OptionsPanel({ value, context, onChange }) {
    useStampPreview(value, context, numberStamps, true);
    return <div className="option-fields">
      <Choice tip={pdfOptionTips['page-numbers'].position} value={value.position} choices={positions}
        onChange={position => onChange({ ...value, position: position as NumberingOptions['position'] })} />
      <Choice tip={pdfOptionTips['page-numbers'].format} value={value.format} choices={numberFormats}
        onChange={format => onChange({ ...value, format: format as NumberingOptions['format'] })} />
      <Numeric tip={pdfOptionTips['page-numbers'].start} value={value.start} min={0} max={999999} onChange={start => onChange({ ...value, start })} />
      <Checkbox tip={pdfOptionTips['page-numbers'].skip} checked={value.skipFirst} onChange={skipFirst => onChange({ ...value, skipFirst })} />
      <Choice tip={pdfOptionTips['page-numbers'].font} value={value.font} choices={fonts} onChange={font => onChange({ ...value, font: font as NumberingOptions['font'] })} />
      <div className="pdf-field-pair">
        <Numeric tip={pdfOptionTips['page-numbers'].size} value={value.size} min={6} max={72} onChange={size => onChange({ ...value, size })} />
        <Numeric tip={pdfOptionTips['page-numbers'].margin} value={value.margin} min={0} max={144} onChange={margin => onChange({ ...value, margin })} />
      </div>
      {value.skipFirst && context.pages.length < 2 && <p className="section-note">There are no pages left to number.</p>}
    </div>;
  },
  async apply(state, options) {
    return { ...state, result: { kind: 'edit', operation: numberStamps(state.pages, options), message: 'Applied page numbers.' } };
  },
};
