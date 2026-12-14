import { useId, useState } from 'react';
import { Button } from '../ui/button';
import { OptionLabel, type OptionTipText } from '../ui/option-tip';
import { Toggle } from '../ui/toggle';

function formatLabel(id: string) {
  switch (id.toLowerCase()) {
    case 'jpeg': return 'JPG';
    case 'webp': return 'WebP';
    case 'webm': return 'WebM';
    case 'opus': return 'Opus';
    case 'quicktime': return 'MOV';
    case 'matroska': return 'MKV';
    case 'original': return 'Original';
    default: return id.toUpperCase();
  }
}

export function ConvertTargets<T extends string>({ inputs, formats, value, onChange, tip, limit }: {
  inputs: string[];
  formats: readonly T[];
  value: string;
  onChange: (value: T) => void;
  tip: OptionTipText;
  limit?: number;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const distinct = new Set(inputs.map(formatLabel));
  const from = distinct.size > 1 ? distinct.size + ' formats' : [...distinct][0] ?? 'From';
  const more = limit !== undefined && formats.length > limit;
  const selectedExtra = more && formats.slice(limit).some(format => format === value);
  const open = expanded || selectedExtra;
  return <div className="option-fields">
    <p className="setting-row" aria-live="polite">{from} → {formatLabel(value)}{inputs.length > 1 && distinct.size === 1 && ' · ' + inputs.length + ' files'}</p>
    <div id={id}><OptionLabel tip={tip} /></div>
    <div className="icon-sizes" role="group" aria-labelledby={id}>
      {formats.slice(0, open ? undefined : limit).map(format =>
        <Toggle type="button" className="h-11" key={format} variant="outline" pressed={value === format}
          onPressedChange={() => onChange(format)}>{formatLabel(format)}</Toggle>)}
      {more && !selectedExtra && <Button className="h-11" type="button" variant="outline" aria-expanded={open}
        onClick={() => setExpanded(!open)}>{open ? 'Less' : 'More'}</Button>}
    </div>
  </div>;
}
