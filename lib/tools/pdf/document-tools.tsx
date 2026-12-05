import { FileArchive, LockKeyhole, LockKeyholeOpen, Tags, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { DisabledOptions } from '../../../components/ui/control-hint';
import { Notice } from '../../../components/ui/notice';
import { OptionField } from '../../../components/ui/option-tip';
import { PdfWorkerClient } from '../../workers/pdf/client';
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

export const compressTool: PdfTool<CompressionOptions> = {
  id: 'compress', name: 'Compress', category: 'pdf', icon: FileArchive, actionLabel: 'Compress PDF',
  description: 'Reduce file size by optimizing images and PDF objects.',
  defaultOptions: defaultCompressionOptions, parseOptions: parseCompressionOptions,
  OptionsPanel({ value, context, onChange }) {
    const source = context.compressionSource;
    const [estimate, setEstimate] = useState<{ value: CompressionOptions; source: Blob; bytes?: number }>();
    useEffect(() => {
      if (!source) return;
      const client = new PdfWorkerClient();
      let live = true;
      const timer = window.setTimeout(() => {
        void client.estimateCompression(source, parseCompressionOptions(value)).then(bytes => {
          if (live) setEstimate({ value, source, bytes });
        }, () => {
          if (live) setEstimate({ value, source });
        }).finally(() => client.stop());
      }, 240);
      return () => {
        live = false;
        window.clearTimeout(timer);
        client.stop();
      };
    }, [source, value]);
    const before = context.originalBytes;
    const current = estimate?.value === value && estimate?.source === source ? estimate : undefined;
    return <div className="option-fields">
      <Choice tip={pdfOptionTips.compress.preset} choices={presets} value={value.preset}
        onChange={selection => {
          const preset = selection as CompressionOptions['preset'];
          onChange(preset === 'custom' ? { ...value, preset } : { ...value, ...compressionPresets[preset], preset, grayscale: false });
        }} />
      <DisabledOptions reason={value.preset !== 'custom' ? 'Choose the Custom preset to change this setting.' : undefined}>
        <div className="pdf-field-pair">
          <Numeric tip={pdfOptionTips.compress.dpi} value={value.dpi} min={72} max={300} onChange={dpi => onChange({ ...value, dpi })} />
          <Numeric tip={pdfOptionTips.compress.quality} value={value.quality} min={1} max={100} onChange={quality => onChange({ ...value, quality })} />
        </div>
        <Checkbox tip={pdfOptionTips.compress.grayscale} checked={value.grayscale} onChange={grayscale => onChange({ ...value, grayscale })} />
      </DisabledOptions>
      <Checkbox tip={pdfOptionTips.compress.linearize} checked={value.linearize} onChange={linearize => onChange({ ...value, linearize })} />
      {context.mobile && <p className="section-note">Images above 16 MP keep their original encoding on mobile.</p>}
      <p className="section-note pdf-size-result" role="status">{before !== undefined && `${formatBytes(before)} → `}
        {current?.bytes !== undefined && source && before !== undefined
          ? `≈ ${formatBytes(Math.round(Math.min(before, before * current.bytes / source.size)))} estimated`
          : source && !current ? 'Estimating size…' : 'Estimate unavailable'}
      </p>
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
    <Button type="button" className="apply" variant="outline" data-apply-action
      disabledReason={!hasPassword ? 'Enter a password first.' : undefined} onClick={submit}>{protect ? 'Protect PDF' : 'Unlock PDF'}</Button>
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
    if (context.requestUnlock) return <Button type="button" onClick={context.requestUnlock}>Enter password</Button>;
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
