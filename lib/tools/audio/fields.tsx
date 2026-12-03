import { ChevronDown } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';

export function AudioSelect({ tip, value, onChange, children }: {
  tip: OptionTipText; value: string | number; onChange: (value: string) => void; children: ReactNode;
}) {
  const id = useId();
  return <div className="field">
    <OptionLabel htmlFor={id} tip={tip} />
    <div className="select-field">
      <select id={id} className="audio-input" value={value} onChange={event => onChange(event.target.value)}>{children}</select>
      <ChevronDown size={14} aria-hidden />
    </div>
  </div>;
}

export function AudioNumber({ tip, value, onChange, min, max, step }: {
  tip: OptionTipText; value: number; onChange: (value: number) => void; min: number; max: number; step: number;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (input.current && input.current.valueAsNumber !== value) input.current.value = String(value);
  }, [value]);
  return <div className="field">
    <OptionLabel htmlFor={id} tip={tip} />
    <input ref={input} id={id} className="audio-input" type="number" defaultValue={value}
      required min={min} max={max} step={step} onChange={event => {
        if (event.target.validity.valid) onChange(event.target.valueAsNumber);
      }} />
  </div>;
}

export function AudioCheck({ tip, checked, onChange }: {
  tip: OptionTipText; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return <OptionCheckbox className="audio-check" tip={tip} checked={checked}
    onChange={event => onChange(event.target.checked)} />;
}
