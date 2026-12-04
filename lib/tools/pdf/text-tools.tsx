import { FileOutput, ScanText } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Notice } from '../../../components/ui/notice';
import { OptionCheckbox, OptionField } from '../../../components/ui/option-tip';
import { Select } from '../../../components/ui/select';
import type { PdfTool } from '.';
import { ocrLanguages, ocrQuality, type ConversionOptions, type OcrOptions } from './ocr-convert';
import { pdfOptionTips } from './option-tips';

export const ocrTool: PdfTool<OcrOptions> = {
  id: 'ocr', name: 'OCR', category: 'pdf', icon: ScanText, actionLabel: 'Make searchable',
  description: 'Recognize scanned words to make pages searchable and selectable.',
  defaultOptions: { quality: 'auto', language: 'eng', alsoEnglish: false, allPages: false },
  parseOptions(input) {
    const value = (input ?? {}) as Partial<OcrOptions>;
    return {
      quality: value.quality === 'fast' || value.quality === 'accurate' ? value.quality : 'auto',
      language: typeof value.language === 'string' && Object.hasOwn(ocrLanguages, value.language) ? value.language : 'eng',
      alsoEnglish: value.alsoEnglish === true, allPages: value.allPages === true,
    };
  },
  OptionsPanel({ value, context, onChange }) {
    const quality = ocrQuality(value.quality, context.mobile);
    return <div className="option-fields">
      <OptionField className="field pdf-field" tip={pdfOptionTips.ocr.language}>
        <Select value={value.language} onChange={event => onChange({ ...value, language: event.target.value as OcrOptions['language'] })}>
          {Object.entries(ocrLanguages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </Select>
      </OptionField>
      <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.ocr.english} checked={value.language !== 'eng' && value.alsoEnglish}
        disabledReason={value.language === 'eng' ? 'English is already selected as the primary language.' : undefined}
        onChange={event => onChange({ ...value, alsoEnglish: event.target.checked })} />
      <OptionField className="field pdf-field" tip={pdfOptionTips.ocr.quality}>
        <Select value={quality} onChange={event => onChange({ ...value, quality: event.target.value as OcrOptions['quality'] })}>
          <option value="fast">Fast</option><option value="accurate">Accurate</option>
        </Select>
      </OptionField>
      <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.ocr.all} checked={value.allPages}
        onChange={event => onChange({ ...value, allPages: event.target.checked })} />
      <p className="section-note">Adds selectable text to scanned pages and keeps their appearance. Language packs download once to this device.</p>
    </div>;
  },
  async apply(state, options) { return { ...state, result: { kind: 'ocr', options } }; },
};

export const convertPdfTool: PdfTool<ConversionOptions> = {
  id: 'pdf-convert', name: 'Convert', category: 'pdf', icon: FileOutput, actionLabel: false,
  description: 'Export PDF content as plain text, Markdown, or Word.',
  defaultOptions: { format: 'txt', pageBreaks: true, wordMode: 'editable', exactText: false, allowMissing: false },
  parseOptions(input) {
    const value = (input ?? {}) as Partial<ConversionOptions>;
    return {
      format: value.format === 'md' || value.format === 'docx' ? value.format : 'txt',
      pageBreaks: value.pageBreaks !== false, wordMode: value.wordMode === 'exact' ? 'exact' : 'editable',
      exactText: value.exactText === true, allowMissing: value.allowMissing === true,
    };
  },
  OptionsPanel({ value, context, onChange, onApply }) {
    const word = value.format === 'docx';
    return <div className="option-fields">
      <OptionField className="field pdf-field" tip={pdfOptionTips['pdf-convert'].format}>
        <Select value={value.format} onChange={event => onChange({ ...value, format: event.target.value as ConversionOptions['format'] })}>
          <option value="txt">Plain text (.txt)</option><option value="md">Markdown (.md)</option><option value="docx">Word (.docx)</option>
        </Select>
      </OptionField>
      <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips['pdf-convert'].breaks} checked={value.pageBreaks}
        disabledReason={word ? 'Choose plain text or Markdown to set page breaks.' : undefined}
        onChange={event => onChange({ ...value, pageBreaks: event.target.checked })} />
        <OptionField className="field pdf-field" tip={pdfOptionTips['pdf-convert'].layout}
          disabledReason={!word ? 'Choose Word to set the document layout.' : undefined}>
          <Select value={value.wordMode} onChange={event => onChange({ ...value, wordMode: event.target.value as ConversionOptions['wordMode'] })}>
            <option value="editable">Editable</option><option value="exact">Exact look</option>
          </Select>
        </OptionField>
        <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips['pdf-convert'].exactText} checked={value.exactText}
          disabledReason={!word || value.wordMode !== 'exact' ? 'Choose Word and Exact look to add selectable text behind the page images.' : undefined}
          onChange={event => onChange({ ...value, exactText: event.target.checked })} />
        {word && (value.wordMode === 'editable'
          ? <Notice announce={false}>Best for text documents. Complex layouts (columns, forms, designed pages) may not convert perfectly.</Notice>
          : <p className="section-note">Each PDF page becomes a full-page image.
              {context.mobile && ' Page images are limited to 16 MP and 8,192 pixels per side on mobile.'}</p>)}
      <Button className="apply" type="button" variant="outline" data-apply-action onClick={() => onApply(value)}>
        Export {word ? 'Word' : value.format === 'md' ? 'Markdown' : 'text'}
      </Button>
    </div>;
  },
  async apply(state, options) { return { ...state, result: { kind: 'conversion', options } }; },
};
