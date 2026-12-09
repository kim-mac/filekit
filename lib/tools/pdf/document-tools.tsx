import { FileArchive, LoaderCircle, LockKeyhole, LockKeyholeOpen, Tags, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { DisabledOptions } from '../../../components/ui/control-hint';
import { Notice } from '../../../components/ui/notice';
import { OptionField } from '../../../components/ui/option-tip';
import { ToolPanelAction } from '../../../components/workspace/tool-panel-action';
import { cachedCompressionEstimate, trialCompression, type CompressionEstimate } from './compression-estimates';
import { formatBytes } from '../image/size-estimate';
import { compressionPresets, defaultCompressionOptions, parseCompressionOptions, type CompressionOptions } from './compression';
import type { SecurityRequest } from './document-operations';
import type { PdfTool } from './index';
import { emptyPdfMetadata, PDF_METADATA_FIELDS, validatePdfMetadata, type PdfMetadata } from './metadata';
import { Checkbox, Choice, Field, Numeric } from './optimize-fields';
import { pdfPasswordMaxBytes, type PdfPermissions } from './security';
import { pdfOptionTips } from './option-tips';

const presets = { light: 'Light · Best quality', balanced: 'Balanced · Recommended', strong: 'Strong · Smallest', custom: 'Custom' };

export function compressionSummary(before: number, after: number) {
  const sizes = `${formatBytes(before)} → ${formatBytes(after)}`;
  if (after >= before) return sizes;
  const savings = 100 * (before - after) / before;
  const percent = savings >= 99.95 ? '>99.9' : savings < .05 ? '<0.1' : Number(savings.toFixed(1));
  return `${sizes}, ${percent}% smaller`;
}

function estimatedSavings({ before, after }: CompressionEstimate) {
  return 100 * (1 - after / before);
}

function formatCompressionEstimate(estimate: CompressionEstimate) {
  const savings = Math.min(99.9, Math.round(estimatedSavings(estimate) * 10) / 10);
  return `≈ ${formatBytes(estimate.after)} (${savings > 0 ? '−' : ''}${savings}%)`;
}

export const compressTool: PdfTool<CompressionOptions> = {
  id: 'compress', name: 'Compress', category: 'pdf', icon: FileArchive, actionLabel: 'Compress PDF',
  description: 'Reduce file size by optimizing images and PDF objects.',
  defaultOptions: defaultCompressionOptions, parseOptions: parseCompressionOptions,
  OptionsPanel({ value, context, onChange }) {
    const target = context.compressionTarget;
    const { dpi, quality, grayscale, linearize, preset } = value;
    const custom = preset === 'custom';
    const options = useMemo<CompressionOptions[]>(() => [
      ...Object.entries(compressionPresets).map(([key, settings]) => ({
        ...settings, preset: key as keyof typeof compressionPresets, grayscale: false, linearize,
      })),
      ...(custom ? [{ preset: 'custom' as const, dpi, quality, grayscale, linearize }] : []),
    ], [custom, custom ? dpi : 0, custom ? quality : 0, custom && grayscale, linearize]);
    const [results, setResults] = useState<{ options: typeof options; target: typeof target;
      values: Partial<Record<CompressionOptions['preset'], CompressionEstimate | null>> }>();
    useEffect(() => {
      if (!target) return;
      const controller = new AbortController();
      function update(option: CompressionOptions, estimate?: CompressionEstimate) {
        if (controller.signal.aborted) return;
        setResults(previous => ({
          options, target,
          values: { ...(previous?.options === options && previous.target === target ? previous.values : {}),
            [option.preset]: estimate ?? null },
        }));
      }
      const timer = window.setTimeout(() => {
        void trialCompression(target, options, controller.signal, update).catch(() => {
          for (const option of options) update(option);
        });
      }, 180);
      return () => { window.clearTimeout(timer); controller.abort(); };
    }, [target, options]);
    const estimates = results?.target === target && results?.options === options ? results?.values : undefined;
    const rows = target ? options.map(option => ({
      option, result: cachedCompressionEstimate(target, option) ?? estimates?.[option.preset],
    })) : [];
    const [light, balanced, strong] = rows.map(row => row.result);
    const sizes = light && balanced && strong ? [light.after, balanced.after, strong.after] : undefined;
    const similar = sizes && Math.max(...sizes) - Math.min(...sizes) <= Math.max(...sizes) * .02;
    const estimateRows = similar ? rows.filter(row => row.option.preset === 'custom') : rows;
    return <div className="option-fields">
      <Choice tip={pdfOptionTips.compress.preset} choices={presets} value={value.preset}
        onChange={selection => {
          const preset = selection as CompressionOptions['preset'];
          onChange(preset === 'custom' ? { ...value, preset } : { ...value, ...compressionPresets[preset], preset, grayscale: false });
        }} />
      {value.preset === 'custom' && <>
        <div className="pdf-field-pair">
          <Numeric tip={pdfOptionTips.compress.dpi} value={value.dpi} min={72} max={300} onChange={dpi => onChange({ ...value, dpi })} />
          <Numeric tip={pdfOptionTips.compress.quality} value={value.quality} min={1} max={100} onChange={quality => onChange({ ...value, quality })} />
        </div>
        <Checkbox tip={pdfOptionTips.compress.grayscale} checked={value.grayscale} onChange={grayscale => onChange({ ...value, grayscale })} />
      </>}
      <Checkbox tip={pdfOptionTips.compress.linearize} checked={value.linearize} onChange={linearize => onChange({ ...value, linearize })} />
      {context.mobile && <p className="section-note">Images above 16 MP keep their original encoding on mobile.</p>}
      {target && <div role="status" aria-label="Compression estimates" className="section-note">
        {similar && balanced && <p>This PDF is mostly text and vector graphics, so all presets give about the same result: {formatCompressionEstimate(balanced)}. Presets make a bigger difference on PDFs with photos or scans.</p>}
        {estimateRows.length > 0 && <dl className="pdf-compression-estimates">
          {estimateRows.map(({ option, result }) => <div key={option.preset}>
            <dt>{presets[option.preset].split(' · ')[0]}</dt>
            <dd data-preset={option.preset} data-bytes={result?.after}>
              {result ? estimatedSavings(result) < 3 ? 'Already compact — little or no reduction expected'
                : formatCompressionEstimate(result)
                : result === null ? 'Estimate unavailable'
                : <><LoaderCircle className="pdf-estimate-spinner" size={14} aria-hidden /> Estimating…</>}
            </dd>
          </div>)}
        </dl>}
      </div>}
    </div>;
  },
  async apply(state, options) {
    return { ...state, result: { kind: 'compression', options } };
  },
};

function strength(password: string) {
  if (!password) return '';
  const variety = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter(pattern => pattern.test(password)).length;
  if (password.length >= 16 || password.length >= 12 && variety >= 3) return 'Strong';
  return password.length >= 10 ? 'Fair' : 'Weak';
}

function PasswordFields({ protect, onPassword }: { protect?: boolean; onPassword: (password: Uint8Array) => void }) {
  const id = useId();
  const control = useRef<HTMLInputElement>(null);
  const [hint, setHint] = useState('');
  const [problem, setProblem] = useState('');
  const [hasPassword, setHasPassword] = useState(false);

  function submit() {
    const input = control.current;
    if (!input || !input.value) return;
    const bytes = new TextEncoder().encode(input.value);
    if (protect && (bytes.length > pdfPasswordMaxBytes || bytes.includes(0))) {
      setProblem(bytes.includes(0) ? 'Enter a password without null characters.'
        : `Use a password within the PDF limit of ${pdfPasswordMaxBytes} UTF-8 bytes.`);
      bytes.fill(0);
      return;
    }
    input.value = '';
    setHint('');
    setHasPassword(false);
    onPassword(bytes);
  }

  return <>
    <OptionField className="field pdf-field" tip={protect ? pdfOptionTips.protect.password : pdfOptionTips.unlock.password}>
      <input ref={control} type="password" autoComplete="off" aria-describedby={protect ? id : undefined}
        aria-invalid={Boolean(problem) || undefined} onChange={event => {
          setProblem('');
          setHasPassword(Boolean(event.currentTarget.value));
          if (protect) setHint(strength(event.currentTarget.value));
        }} onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            submit();
          }
        }} />
    </OptionField>
    {protect && <p className="section-note" id={id} aria-live="polite">
      {hint ? `Password strength · ${hint}` : 'Use a long passphrase for stronger protection.'}
    </p>}
    {problem && <Notice variant="error">{problem}</Notice>}
    <ToolPanelAction><Button type="button" className="apply" variant="outline" data-apply-action
      disabledReason={!hasPassword ? 'Enter a password first.' : undefined} onClick={submit}>{protect ? 'Protect PDF' : 'Unlock PDF'}</Button></ToolPanelAction>
  </>;
}

const allPermissions: PdfPermissions = { print: true, copy: true, edit: true };
type ProtectOptions = { permissions: PdfPermissions; password?: Uint8Array };
type UnlockOptions = { password?: Uint8Array };

export const protectTool: PdfTool<ProtectOptions> = {
  id: 'protect', name: 'Protect', category: 'pdf', icon: LockKeyhole, actionLabel: false,
  description: 'Require a password to open the PDF and set reader permissions.',
  defaultOptions: { permissions: allPermissions },
  parseOptions(input) {
    const value = input as ProtectOptions;
    return { permissions: { print: value.permissions?.print !== false, copy: value.permissions?.copy !== false,
      edit: value.permissions?.edit !== false }, password: value.password instanceof Uint8Array ? value.password : undefined };
  },
  OptionsPanel({ value, onChange, onApply }) {
    return <div className="option-fields">
      <Notice variant="warning" announce={false}>Save your password in a safe place. A forgotten password can’t be recovered.</Notice>
      <fieldset className="option-fields">
        <legend>Permissions in compatible readers</legend>
        {(['print', 'copy', 'edit'] as const).map(permission =>
          <Checkbox key={permission} tip={pdfOptionTips.protect[permission]} checked={value.permissions[permission]}
            onChange={checked => onChange({ permissions: { ...value.permissions, [permission]: checked } })} />)}
      </fieldset>
      <PasswordFields protect onPassword={password => onApply({ permissions: value.permissions, password })} />
    </div>;
  },
  async apply(state, { password, permissions }) {
    if (!password?.length) throw new Error('Enter an open password.');
    const request: SecurityRequest = { kind: 'protect', password, permissions };
    return { ...state, result: { kind: 'security', request } };
  },
};

export const unlockTool: PdfTool<UnlockOptions> = {
  id: 'unlock', name: 'Unlock', category: 'pdf', icon: LockKeyholeOpen, actionLabel: false,
  description: 'Save a copy that opens without a password.',
  defaultOptions: {},
  parseOptions(input) {
    const password = (input as UnlockOptions).password;
    return { password: password instanceof Uint8Array ? password : undefined };
  },
  OptionsPanel({ context, onApply }) {
    if (context.requestUnlock) return <ToolPanelAction><Button type="button" onClick={context.requestUnlock}>Enter password</Button></ToolPanelAction>;
    return <DisabledOptions reason={!context.encrypted ? 'This PDF already opens without a password.' : undefined}>
    <div className="option-fields">
      <p className="section-note">Enter the current password to save a copy that opens without one.</p>
      <PasswordFields onPassword={password => onApply({ password })} />
    </div></DisabledOptions>;
  },
  async apply(state, { password }) {
    if (!password?.length) throw new Error('Enter the current PDF password.');
    const request: SecurityRequest = { kind: 'unlock', password };
    return { ...state, result: { kind: 'security', request } };
  },
};

interface MetadataOptions { value: PdfMetadata | null }
export const metadataTool: PdfTool<MetadataOptions> = {
  id: 'metadata', name: 'Metadata', category: 'pdf', icon: Tags, actionLabel: 'Apply metadata',
  description: 'Review, edit, or remove document properties.',
  defaultOptions: { value: emptyPdfMetadata() },
  parseOptions: input => input as MetadataOptions,
  getApplyError({ value }, context) {
    return value === null ? undefined : context.metadata === undefined
      ? context.metadataError ?? 'Reading PDF metadata.' : validatePdfMetadata(value);
  },
  OptionsPanel({ value: { value }, context, onChange, onApply }) {
    const fields = value ?? emptyPdfMetadata();
    const problem = value && validatePdfMetadata(value);
    return <div className="option-fields">
      <Notice announce={false}>Microsoft Print to PDF and other tools can put your name in the Author field.</Notice>
      {context.metadata === undefined && (context.metadataError ? <Notice variant="error">{context.metadataError}</Notice>
        : <p className="section-note" role="status">Reading PDF metadata…</p>)}
      <DisabledOptions reason={context.metadata === undefined ? context.metadataError ?? 'Wait for the PDF metadata to load.' : undefined}>
        {PDF_METADATA_FIELDS.map(({ key }) => <Field key={key} tip={pdfOptionTips.metadata[key]} value={fields[key]}
          placeholder={key.endsWith('Date') ? 'YYYY-MM-DD' : undefined}
          onChange={event => onChange({ value: { ...fields, [key]: event.target.value } })} />)}
      </DisabledOptions>
      {problem && <Notice variant="warning">{problem}</Notice>}
      <Button type="button" variant="outline" data-tone="danger" onClick={() => onApply({ value: null })}><Trash2 aria-hidden /> Remove all metadata</Button>
    </div>;
  },
  async apply(state, { value }) {
    return { ...state, result: { kind: 'edit', operation: { kind: 'metadata', value },
      message: value === null ? 'Removed PDF metadata.' : 'Updated PDF metadata.' } };
  },
};
