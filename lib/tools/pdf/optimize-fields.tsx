import { useId, type ComponentProps } from 'react';
import { Select } from '../../../components/ui/select';

export function Choice({ label, choices, value, onChange }: {
  label: string; choices: Readonly<Record<string, string>>; value: string; onChange: (value: string) => void;
}) {
  const id = useId();
  return <div className="field pdf-field"><label htmlFor={id}>{label}</label>
    <Select id={id} value={value} onChange={event => onChange(event.target.value)}>
      {Object.entries(choices).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </Select>
  </div>;
}

export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return <label className="field pdf-field"><span>{label}</span><input {...props} /></label>;
}

export function Numeric({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  return <Field label={label} type="number" min={min} max={max} value={value}
    onChange={event => onChange(Number(event.target.value))} />;
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="pdf-checkbox"><input type="checkbox" checked={checked}
    onChange={event => onChange(event.target.checked)} /> {label}</label>;
}
