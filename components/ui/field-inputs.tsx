'use client';

import { useId, useRef, type ComponentProps } from 'react';
import { Button } from './button';
import { OptionInput, useDisabledReason } from './control-hint';
import { OptionLabel, type OptionTipText } from './option-tip';

export function NumberInput({ suffix, ...props }: Omit<ComponentProps<'input'>, 'type'> & { suffix?: string }) {
  return <span className="number-field">
    <OptionInput {...props} type="number" data-slot="number-input" />
    {suffix && <span className="number-suffix" aria-hidden>{suffix}</span>}
  </span>;
}

export function FilePickerInput({ onFile, ...props }: Omit<ComponentProps<'input'>, 'type' | 'onChange' | 'hidden'> & {
  onFile: (file: File) => void;
}) {
  const reason = useDisabledReason();
  return <input {...props} type="file" hidden disabled={Boolean(reason || props.disabled)} data-slot="file-picker-input"
    onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) onFile(file);
    }} />;
}

export function FilePicker({ tip, buttonLabel, accept, disabled, onFile }: {
  tip: OptionTipText; buttonLabel: string; accept: string; disabled?: boolean; onFile: (file: File) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  return <div className="field" data-slot="file-picker">
    <OptionLabel tip={tip} htmlFor={id} />
    <FilePickerInput ref={input} id={id} accept={accept} disabled={disabled} onFile={onFile} />
    <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}>{buttonLabel}</Button>
  </div>;
}
