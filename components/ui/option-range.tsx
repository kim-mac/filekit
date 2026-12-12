import { useId } from 'react';
import { OptionLabel, type OptionTipText } from './option-tip';
import { Slider } from './slider';

export function OptionRange({ disabled, tip, value, limits: [min, max], unit, onChange }: {
  disabled?: boolean; tip: OptionTipText; value: number; limits: readonly [number, number]; unit: string; onChange: (value: number) => void;
}) {
  const id = useId();
  return <div className="quality-field">
    <div className="option-value-label"><OptionLabel tip={tip} descriptionId={id} /><output>{value}{unit}</output></div>
    <Slider disabled={disabled} className="h-11" aria-label={tip[0]} aria-describedby={id} min={min} max={max}
      value={[value]} onValueChange={([next]) => onChange(next)} />
  </div>;
}
