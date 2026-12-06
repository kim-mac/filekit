import type { ComponentProps } from 'react';
import { OptionCheckbox, OptionField, type OptionTipText } from '../../../components/ui/option-tip';
import { NumberInput } from '../../../components/ui/field-inputs';
import { Select, SelectOption } from '../../../components/ui/select';

export function Choice({ tip, choices, value, onChange }: {
  tip: OptionTipText; choices: Readonly<Record<string, string>>; value: string; onChange: (value: string) => void;
}) {
  return <OptionField className="field pdf-field" tip={tip}>
    <Select value={value} onValueChange={onChange}>
      {Object.entries(choices).map(([key, text]) => <SelectOption key={key} value={key}>{text}</SelectOption>)}
    </Select>
  </OptionField>;
}

export function Field({ tip, ...props }: ComponentProps<'input'> & { tip: OptionTipText }) {
  return <OptionField className="field pdf-field" tip={tip}><input {...props} /></OptionField>;
}

export function Numeric({ tip, value, min, max, onChange }: {
  tip: OptionTipText; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  return <OptionField tip={tip}><NumberInput min={min} max={max} value={value}
    onChange={event => onChange(Number(event.target.value))} /></OptionField>;
}

export function Checkbox({ tip, checked, onChange }: { tip: OptionTipText; checked: boolean; onChange: (value: boolean) => void }) {
  return <OptionCheckbox className="pdf-checkbox" tip={tip} checked={checked}
    onChange={event => onChange(event.target.checked)} />;
}
