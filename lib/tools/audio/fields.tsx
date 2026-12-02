import { ChevronDown } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

export function AudioSelect({ label, value, onChange, children }: {
  label: string; value: string | number; onChange: (value: string) => void; children: ReactNode;
}) {
  const id = useId();
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="select-field">
      <select id={id} className="audio-input" value={value} onChange={event => onChange(event.target.value)}>{children}</select>
      <ChevronDown size={14} aria-hidden />
    </div>
  </div>;
}

export function AudioNumber({ label, value, onChange, min, max, step }: {
  label: string; value: number; onChange: (value: number) => void; min: number; max: number; step: number;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (input.current && input.current.valueAsNumber !== value) input.current.value = String(value);
  }, [value]);
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <input ref={input} id={id} className="audio-input" type="number" defaultValue={value}
      required min={min} max={max} step={step} onChange={event => {
        if (event.target.validity.valid) onChange(event.target.valueAsNumber);
      }} />
  </div>;
}

export function AudioCheck({ label, checked, onChange }: {
  label: string; checked: boolean; onChange: (checked: boolean) => void;
}) {
  return <label className="audio-check">
    <input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /> {label}
  </label>;
}
