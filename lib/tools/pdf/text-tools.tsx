import { FileOutput, ScanText } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Notice } from '../../../components/ui/notice';
import { OptionCheckbox, OptionField } from '../../../components/ui/option-tip';
import { Select, SelectOption } from '../../../components/ui/select';
import { ToolPanelAction } from '../../../components/workspace/tool-panel-action';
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
        <Select value={value.language} onValueChange={selection => onChange({ ...value, language: selection as OcrOptions['language'] })}>
          {Object.entries(ocrLanguages).map(([code, name]) => <SelectOption key={code} value={code}>{name}</SelectOption>)}
        </Select>
      </OptionField>
      {value.language !== 'eng' && <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.ocr.english} checked={value.alsoEnglish}
        onChange={event => onChange({ ...value, alsoEnglish: event.target.checked })} />}
      <OptionField className="field pdf-field" tip={pdfOptionTips.ocr.quality}>
        <Select value={quality} onValueChange={selection => onChange({ ...value, quality: selection as OcrOptions['quality'] })}>
          <SelectOption value="fast">Fast</SelectOption><SelectOption value="accurate">Accurate</SelectOption>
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
        <Select value={value.format} onValueChange={selection => onChange({ ...value, format: selection as ConversionOptions['format'] })}>
          <SelectOption value="txt">Plain text (.txt)</SelectOption><SelectOption value="md">Markdown (.md)</SelectOption><SelectOption value="docx">Word (.docx)</SelectOption>
        </Select>
      </OptionField>
      {word ? <>
        <OptionField className="field pdf-field" tip={pdfOptionTips['pdf-convert'].layout}>
          <Select value={value.wordMode} onValueChange={selection => onChange({ ...value, wordMode: selection as ConversionOptions['wordMode'] })}>
            <SelectOption value="editable">Editable</SelectOption><SelectOption value="exact">Exact look</SelectOption>
          </Select>
        </OptionField>
        {value.wordMode === 'exact' && <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips['pdf-convert'].exactText} checked={value.exactText}
          onChange={event => onChange({ ...value, exactText: event.target.checked })} />}
        {value.wordMode === 'editable'
          ? <Notice announce={false}>Best for text documents. Complex layouts (columns, forms, designed pages) may not convert perfectly.</Notice>
          : <p className="section-note">Each PDF page becomes a full-page image.
              {context.mobile && ' Page images are limited to 16 MP and 8,192 pixels per side on mobile.'}</p>}
      </> : <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips['pdf-convert'].breaks} checked={value.pageBreaks}
        onChange={event => onChange({ ...value, pageBreaks: event.target.checked })} />}
      <ToolPanelAction><Button className="apply" type="button" variant="outline" data-apply-action onClick={() => onApply(value)}>
        Export {word ? 'Word' : value.format === 'md' ? 'Markdown' : 'text'}
      </Button></ToolPanelAction>
    </div>;
  },
  async apply(state, options) { return { ...state, result: { kind: 'conversion', options } }; },
};
