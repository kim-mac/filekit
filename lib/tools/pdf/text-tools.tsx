import { FileOutput, ScanText } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Notice } from '../../../components/ui/notice';
import { Select } from '../../../components/ui/select';
import type { PdfTool } from '.';
import { ocrLanguages, ocrQuality, type ConversionOptions, type OcrOptions } from './ocr-convert';

export const ocrTool: PdfTool<OcrOptions> = {
  id: 'ocr', name: 'OCR', category: 'pdf', icon: ScanText, actionLabel: 'Make searchable',
  defaultOptions: { quality: 'auto', language: 'eng', alsoEnglish: false, allPages: false },
  parseOptions(input) {
    const value = (input ?? {}) as Partial<OcrOptions>;
    return {
      quality: value.quality === 'fast' || value.quality === 'accurate' ? value.quality : 'auto',
      language: typeof value.language === 'string' && Object.hasOwn(ocrLanguages, value.language) ? value.language : 'eng',
      alsoEnglish: value.alsoEnglish === true, allPages: value.allPages === true,
    };
  },
  getApplyError(_value, { canRender }) {
    if (!canRender) return 'Open this PDF in a browser with worker rendering to use OCR.';
  },
  OptionsPanel({ value, context, onChange }) {
    const quality = ocrQuality(value.quality, context.mobile);
    return <div className="option-fields">
      <label className="field pdf-field"><span>OCR language</span>
        <Select value={value.language} onChange={event => onChange({ ...value, language: event.target.value as OcrOptions['language'] })}>
          {Object.entries(ocrLanguages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </Select>
      </label>
      {value.language !== 'eng' && <label className="pdf-checkbox">
        <input type="checkbox" checked={value.alsoEnglish}
          onChange={event => onChange({ ...value, alsoEnglish: event.target.checked })} /> Also recognize English
      </label>}
      <label className="field pdf-field"><span>OCR quality</span>
        <Select value={quality} onChange={event => onChange({ ...value, quality: event.target.value as OcrOptions['quality'] })}>
          <option value="fast">Fast</option><option value="accurate">Accurate</option>
        </Select>
      </label>
      <label className="pdf-checkbox">
        <input type="checkbox" checked={value.allPages}
          onChange={event => onChange({ ...value, allPages: event.target.checked })} /> OCR all pages anyway
      </label>
      <p className="section-note">Adds selectable text to scanned pages and keeps their appearance. Language packs download once to this device.</p>
      {!context.canRender && <p className="section-note">{ocrTool.getApplyError?.(value, context)}</p>}
    </div>;
  },
  async apply(state, options) { return { ...state, result: { kind: 'ocr', options } }; },
};

export const convertPdfTool: PdfTool<ConversionOptions> = {
  id: 'pdf-convert', name: 'Convert', category: 'pdf', icon: FileOutput, actionLabel: false,
  defaultOptions: { format: 'txt', pageBreaks: true, wordMode: 'editable', exactText: false, allowMissing: false },
  parseOptions(input) {
    const value = (input ?? {}) as Partial<ConversionOptions>;
    return {
      format: value.format === 'md' || value.format === 'docx' ? value.format : 'txt',
      pageBreaks: value.pageBreaks !== false, wordMode: value.wordMode === 'exact' ? 'exact' : 'editable',
      exactText: value.exactText === true, allowMissing: value.allowMissing === true,
    };
  },
  getApplyError({ format, wordMode }, { canRender }) {
    if (format === 'docx' && wordMode === 'exact' && !canRender) {
      return 'Open this PDF in a browser with worker rendering to export full-page images.';
    }
  },
  OptionsPanel({ value, context, onChange, onApply }) {
    const message = convertPdfTool.getApplyError?.(value, context);
    const word = value.format === 'docx';
    return <div className="option-fields">
      <label className="field pdf-field"><span>Output format</span>
        <Select value={value.format} onChange={event => onChange({ ...value, format: event.target.value as ConversionOptions['format'] })}>
          <option value="txt">Plain text (.txt)</option><option value="md">Markdown (.md)</option><option value="docx">Word (.docx)</option>
        </Select>
      </label>
      {!word && <label className="pdf-checkbox">
        <input type="checkbox" checked={value.pageBreaks}
          onChange={event => onChange({ ...value, pageBreaks: event.target.checked })} /> Include page breaks
      </label>}
      {word && <>
        <label className="field pdf-field"><span>Word layout</span>
          <Select value={value.wordMode} onChange={event => onChange({ ...value, wordMode: event.target.value as ConversionOptions['wordMode'] })}>
            <option value="editable">Editable</option><option value="exact">Exact look</option>
          </Select>
        </label>
        {value.wordMode === 'editable'
          ? <Notice announce={false}>Best for text documents. Complex layouts (columns, forms, designed pages) may not convert perfectly.</Notice>
          : <>
            <label className="pdf-checkbox"><input type="checkbox" checked={value.exactText}
              onChange={event => onChange({ ...value, exactText: event.target.checked })} /> Include text below each page image</label>
            <p className="section-note">Each PDF page becomes a full-page image.
              {context.mobile && ' Page images are limited to 16 MP and 8,192 pixels per side on mobile.'}</p>
          </>}
      </>}
      {message && <p className="section-note">{message}</p>}
      <Button className="apply" type="button" disabled={Boolean(message)} onClick={() => onApply(value)}>
        Export {word ? 'Word' : value.format === 'md' ? 'Markdown' : 'text'}
      </Button>
    </div>;
  },
  async apply(state, options) { return { ...state, result: { kind: 'conversion', options } }; },
};
