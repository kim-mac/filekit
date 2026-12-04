import { useId } from 'react';
import { OptionLabel, type OptionTipText } from './option-tip';
import { OptionInput } from './control-hint';

interface ColorFieldProps {
  tip: OptionTipText;
  value: string;
  onChange: (color: string) => void;
  disabled?: boolean;
}

export function ColorField({ tip, value, onChange, disabled }: ColorFieldProps) {
  const id = useId();
  return (
    <div className="color-field">
      <OptionLabel htmlFor={id} tip={tip} />
      <span className="color-value">
        <OptionInput id={id} type="color" value={value} disabled={disabled} onChange={event => onChange(event.currentTarget.value)} />
        <span aria-hidden>{value.toUpperCase()}</span>
      </span>
    </div>
  );
}
