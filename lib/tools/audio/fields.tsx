import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { DisabledOptions, OptionInput } from '../../../components/ui/control-hint';
import { Select } from '../../../components/ui/select';

export function AudioSelect({ tip, value, onChange, children, disabledReason }: {
  tip: OptionTipText; value: string | number; onChange: (value: string) => void; children: ReactNode; disabledReason?: string;
}) {
  const id = useId();
  return <DisabledOptions reason={disabledReason}><div className="field">
    <OptionLabel htmlFor={id} tip={tip} />
    <Select id={id} className="audio-input" value={value} onChange={event => onChange(event.target.value)}>{children}</Select>
  </div></DisabledOptions>;
}

export function AudioNumber({ tip, value, onChange, min, max, step, disabledReason }: {
  tip: OptionTipText; value: number; onChange: (value: number) => void; min: number; max: number; step: number; disabledReason?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (input.current && input.current.valueAsNumber !== value) input.current.value = String(value);
  }, [value]);
  return <DisabledOptions reason={disabledReason}><div className="field">
    <OptionLabel htmlFor={id} tip={tip} />
    <OptionInput ref={input} id={id} className="audio-input" type="number" defaultValue={value}
      required min={min} max={max} step={step} onChange={event => {
        if (event.target.validity.valid) onChange(event.target.valueAsNumber);
      }} />
  </div></DisabledOptions>;
}

export function AudioCheck({ tip, checked, onChange, disabledReason }: {
  tip: OptionTipText; checked: boolean; onChange: (checked: boolean) => void; disabledReason?: string;
}) {
  return <OptionCheckbox className="audio-check" tip={tip} checked={checked} disabledReason={disabledReason}
    onChange={event => onChange(event.target.checked)} />;
}
