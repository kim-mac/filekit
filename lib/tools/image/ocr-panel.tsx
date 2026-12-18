import { trackExport } from '@/lib/analytics/client';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Download } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { EnabledOptions } from '../../../components/ui/control-hint';
import { ChoiceGroup } from '../../../components/ui/choice-group';
import { Notice } from '../../../components/ui/notice';
import { OptionLabel } from '../../../components/ui/option-tip';
import { useObjectUrl } from '../../../components/workspace/use-object-url';
import { InlineWorkspaceProgress } from '../../../components/workspace/workspace-progress';
import { isMobileDevice } from '../../core/device';
import { originalBaseName } from '../../core/file-name';
import { processingMessage } from '../../core/processing-error';
import { ImageWorkerClient } from '../../workers/image-client';
import type { ImageOcrOutcome, OcrProgress } from '../../workers/image/types';
import { ocrLanguages } from '../pdf/ocr-convert';
import type { ImageToolContext, OcrFile } from './context';
import { CropEditor } from './crop-panel';
import { fullBounds } from './geometry';
import { formatOcrText, parseOcrLanguages, type ImageOcrLine, type ImageOcrOptions, type OcrLanguage } from './ocr-options';
import type { OcrSource, SavedOcrResult } from './ocr-state';
import { imageOptionTips } from './option-tips';
import './ocr-panel.css';

const languageKey = 'filekit-image-ocr-languages';
const emptyFiles: readonly OcrFile[] = [];
const initialArea = { left: .1, top: .1, right: .9, bottom: .9 };
const tips = imageOptionTips['image-to-text'];

function matches(record: SavedOcrResult | undefined, source: OcrSource): record is SavedOcrResult {
  return Boolean(record && record.file.stack === source.file.stack &&
    record.area === source.area && record.languages === source.languages);
}

function LineHighlights({ lines, select }: { lines: readonly ImageOcrLine[]; select: (line: ImageOcrLine, index: number) => void }) {
  return <div className="ocr-lines" role="group" aria-label="Recognized lines on the image">
    {lines.map((line, index) => {
      const { left, top, right, bottom } = line.bounds;
      return <button key={index} type="button" aria-label={line.text} title={line.text}
        style={{ left: `${100 * left}%`, top: `${100 * top}%`, width: `${100 * (right - left)}%`, height: `${100 * (bottom - top)}%` }}
        onClick={() => select(line, index)} />;
    })}
  </div>;
}

export default function ImageOcrPanel({ context, value }: { context: ImageToolContext; value: ImageOcrOptions }) {
  const [client] = useState(() => new ImageWorkerClient());
  const [languages, setLanguages] = useState<readonly OcrLanguage[]>(value.languages);
  const [languageReady, setLanguageReady] = useState(false);
  const { ocrState: { area, keepLines, areas, records }, setOcrState } = context;
  const latest = useRef(records);
  const [progress, setProgress] = useState<OcrProgress>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [paused, setPaused] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [copyError, setCopyError] = useState('');
  const textBox = useRef<HTMLTextAreaElement>(null);
  const textId = useId();
  const selection = context.ocrSelection;
  const selectedArea = (selection && areas.get(selection.id)) ?? fullBounds;
  const files = context.ocrFiles ?? emptyFiles;
  const mobile = isMobileDevice();
  const languageCodes = languages.join('+');
  const sources = useMemo(() => files.map(file => ({
    file, area: area === 'selection' ? areas.get(file.id) ?? fullBounds : fullBounds, languages: languageCodes,
  })), [files, area, areas, languageCodes]);
  const selected = sources.find(({ file }) => file.id === selection?.id);
  const record = selection && records.get(selection.id);
  const current = selected && matches(record || undefined, selected) ? record : undefined;
  const paragraphs = current?.result?.paragraphs;
  const formatted = useMemo(() => formatOcrText(paragraphs?.map(paragraph => paragraph.map(line => line.text)) ?? [], keepLines),
    [paragraphs, keepLines]);
  const text = current?.edited ?? formatted.text;
  const textBlob = useMemo(() => text.trim() ? new Blob([text], { type: 'text/plain;charset=utf-8' }) : undefined, [text]);
  const downloadUrl = useObjectUrl(textBlob);
  const allReady = sources.length > 1 && sources.every(source => matches(records.get(source.file.id), source));

  useEffect(() => {
    try {
      const saved = parseOcrLanguages(JSON.parse(localStorage.getItem(languageKey) ?? 'null'));
      if (saved.length) setLanguages(saved);
    } catch { /* Storage may be unavailable. */ }
    setLanguageReady(true);
  }, []);

  useEffect(() => {
    setFeedback('');
    setCopyError('');
  }, [languageCodes, area, selection?.id, text]);

  useEffect(() => {
    latest.current = records;
  }, [records]);

  useEffect(() => {
    if (!languageReady || !files.length || context.ocrPending || paused) return;
    const pending = sources.filter(source => {
      const record = latest.current.get(source.file.id);
      return !matches(record, source) || Boolean(retry && record.error);
    });
    if (!pending.length) return;
    let active = true;
    setError('');
    setProgress({ message: 'Preparing text recognition', step: 1, totalSteps: 4, fraction: 0 });
    const timer = window.setTimeout(() => {
      void client.run<ImageOcrOutcome[], OcrProgress>((worker, report) => worker.recognizeImages({
        files: pending.map(({ file: { stack: _, ...file }, area }) => ({ ...file, area })),
        languages,
        mobile,
      }, report), update => { if (active) setProgress(update); }).then(results => {
        if (!active) return;
        setOcrState(previous => {
          const records = new Map(previous.records);
          for (const [index, result] of results.entries()) records.set(result.id, { ...pending[index], ...result });
          return { ...previous, records };
        });
      }).catch(reason => {
        if (active) setError(processingMessage(reason, 'Could not recognize text. Try again.'));
      }).finally(() => { if (active) setProgress(undefined); });
    }, area === 'selection' ? 350 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      client.stop();
      setProgress(undefined);
    };
  }, [area, client, context.ocrPending, files.length, languageReady, languages, mobile, paused, retry, setOcrState, sources]);

  function changeLanguage(code: OcrLanguage, checked: boolean) {
    const next = checked ? [...languages, code] : languages.filter(item => item !== code);
    if (!next.length) return;
    setLanguages(next);
    setPaused(false);
    try { localStorage.setItem(languageKey, JSON.stringify(next)); } catch { /* Storage may be unavailable. */ }
  }

  function selectLine(line: ImageOcrLine, index: number) {
    const range = formatted.ranges[index];
    if (!textBox.current || !range) return;
    const match = text.slice(range.start, range.end) === line.text ? range.start : text.indexOf(line.text);
    const start = match < 0 ? Math.min(range.start, text.length) : match;
    textBox.current.focus();
    textBox.current.setSelectionRange(start, match < 0 ? start : start + line.text.length);
  }

  async function copy(content: string, all = false) {
    try {
      await navigator.clipboard.writeText(content);
      setCopyError('');
      setFeedback(all ? 'All text copied' : 'Copied');
    } catch {
      setCopyError('Clipboard access was blocked. Select the text and use your device’s Copy command.');
    }
  }

  const combined = allReady ? sources.map(({ file }) => {
    const item = records.get(file.id);
    return item?.edited ?? formatOcrText(item?.result?.paragraphs.map(paragraph => paragraph.map(line => line.text)) ?? [], keepLines).text;
  }).filter(value => value.trim()).join('\n\n') : '';
  const lines = paragraphs?.flat() ?? [];
  const highlights = lines.length > 0 && <LineHighlights lines={lines} select={selectLine} />;

  return <div className="option-fields ocr-panel">
    <fieldset>
      <legend><OptionLabel tip={tips.language} /></legend>
      <div className="ocr-languages">
        {Object.entries(ocrLanguages).map(([key, label]) => {
          const code = key as OcrLanguage;
          const checked = languages.includes(code);
          return <label key={code}><Checkbox checked={checked} disabled={checked && languages.length === 1}
            onChange={event => changeLanguage(code, event.currentTarget.checked)} />{label}</label>;
        })}
      </div>
    </fieldset>
    <fieldset>
      <legend><OptionLabel tip={tips.area} /></legend>
      <ChoiceGroup label="Area" value={area} items={[
        { value: 'whole', label: 'Whole image' }, { value: 'selection', label: 'Select area' },
      ]} onChange={next => {
        setOcrState(previous => ({
          ...previous, area: next,
          areas: next === 'selection' && selection && !previous.areas.has(selection.id)
            ? new Map(previous.areas).set(selection.id, initialArea) : previous.areas,
        }));
        setPaused(false);
        if (next === 'selection') {
          context.resumeDrawing?.();
        }
      }} />
      {area === 'selection' && <p className="section-note">Drag the box or its corners around the text. Use the arrow keys to move the focused box or corner.</p>}
    </fieldset>
    <fieldset>
      <legend><OptionLabel tip={tips.layout} /></legend>
      <ChoiceGroup label="Text layout" value={keepLines ? 'lines' : 'paragraphs'} items={[
        { value: 'lines', label: 'Keep line breaks' }, { value: 'paragraphs', label: 'Join into paragraphs' },
      ]} onChange={next => setOcrState(previous => ({ ...previous, keepLines: next === 'lines' }))} />
    </fieldset>
    {selection && <p className="section-note">{mobile ? 'Fast OCR for mobile' : 'Best quality OCR'}</p>}
    {selection && context.previewTarget && context.previewUrl && (area === 'selection' ? createPortal(
      <CropEditor key={selection.id} value={{ bounds: selectedArea, orientation: 1 }} context={context}
        label="Text area crop box" onChange={({ bounds }) => {
          setPaused(false);
          setOcrState(previous => ({ ...previous, areas: new Map(previous.areas).set(selection.id, bounds) }));
        }}>{highlights}</CropEditor>, context.previewTarget
    ) : highlights && createPortal(<div className="ocr-overlay-frame">
      <div className="ocr-overlay-image" style={{ '--ocr-ratio': context.size.width / context.size.height } as CSSProperties}>
        {highlights}
      </div>
    </div>, context.previewTarget))}
    {progress && <InlineWorkspaceProgress job={{ update: progress, file: progress.file, label: 'Text recognition progress',
      cancelLabel: 'Cancel text recognition', cancel: () => { setPaused(true); setProgress(undefined); } }} />}
    {paused && <Button type="button" onClick={() => setPaused(false)}>Resume text recognition</Button>}
    {(error || current?.error) && <Notice variant="error" onRetry={() => setRetry(value => value + 1)}>
      {error || current?.error}
    </Notice>}
    {current?.result && <>
      {!paragraphs?.length || current.result.confidence < 65 ? <Notice variant="warning">
        {paragraphs?.length ? 'Some text may be incorrect.' : 'No text was found.'} Try a sharper image or select the text area.
      </Notice> : null}
      <div className="field ocr-result">
        <label htmlFor={textId}>Recognized text</label>
        {files.length > 1 && <p className="section-note">{selection?.name}</p>}
        <textarea id={textId} ref={textBox} value={text} dir="auto" rows={6} spellCheck={false}
          onChange={event => {
            const edited = event.currentTarget.value;
            setOcrState(previous => ({ ...previous, records: new Map(previous.records).set(current.id, { ...current, edited }) }));
          }} />
      </div>
      <div className="ocr-actions">
        <Button type="button" disabled={!text.trim()} onClick={() => void copy(text)}><Copy aria-hidden />Copy text</Button>
        {downloadUrl && <Button asChild variant="outline"><a href={downloadUrl} onClick={() => trackExport('image', 'image-to-text', current.file.original.name, 'output.txt')}
          download={`${originalBaseName(selection?.name ?? current.file.original.name)}.txt`}><Download aria-hidden />Download .txt</a></Button>}
      </div>
    </>}
    {combined && <EnabledOptions><Button type="button" variant="outline" onClick={() => void copy(combined)}>
      <Copy aria-hidden />Copy all
    </Button></EnabledOptions>}
    <p className={feedback ? 'section-note' : 'sr-only'} role="status">{feedback}</p>
    {copyError && <Notice variant="error" onDismiss={() => setCopyError('')}>{copyError}</Notice>}
  </div>;
}
