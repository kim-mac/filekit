import { useId, useState, type ReactNode } from 'react';
import { ColorField } from '../../../components/ui/color-field';
import { FilePicker, NumberInput } from '../../../components/ui/field-inputs';
import { OptionCheckbox, OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { Select, SelectGroup, SelectOption } from '../../../components/ui/select';
import { imageOptionTips } from './option-tips';
import { clamp, textEffectLimits, textFontGroups, textFonts, textPreset, textPresets, type TextFont, type TextLayer } from './text-options';
import samples from './text-font-samples.json';

const tips = imageOptionTips.text;

function Choice({ tip, value, children, onChange }: {
  tip: OptionTipText; value: string | number; children: ReactNode; onChange: (value: string) => void;
}) {
  const id = useId();
  return <div className="field">
    <OptionLabel htmlFor={id} tip={tip} />
    <Select id={id} value={value} onValueChange={onChange}>{children}</Select>
  </div>;
}

function Quantity({ tip, value, min, max, step = 1, suffix, onChange }: {
  tip: OptionTipText; value: number; min: number; max: number; step?: number; suffix?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  return <div className="field">
    <OptionLabel htmlFor={id} tip={tip} />
    <NumberInput id={id} suffix={suffix} min={min} max={max} step={step} value={draft ?? Number(value.toFixed(2))}
      onChange={event => setDraft(event.currentTarget.value)}
      onBlur={event => {
        const next = event.currentTarget.valueAsNumber;
        if (draft !== undefined && Number.isFinite(next)) {
          const rounded = min + Math.round((next - min) / step) * step;
          const bounded = clamp(Number(rounded.toFixed(2)), min, max);
          if (bounded !== value) onChange(bounded);
        }
        setDraft(undefined);
      }}
      onKeyDown={event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }} />
  </div>;
}

export default function TextStyleFields({ layer, localFonts, loadingFont, onUpload, onChange }: {
  layer: TextLayer;
  localFonts: readonly TextFont[];
  loadingFont: boolean;
  onUpload: (file: File) => void;
  onChange: (layer: TextLayer) => void;
}) {
  const set = <Key extends keyof TextLayer>(key: Key, value: TextLayer[Key]) => onChange({ ...layer, [key]: value });
  return <div className="option-fields text-style">
    <Choice tip={tips.preset} value="custom" onChange={value => onChange(textPreset(layer, value as keyof typeof textPresets))}>
      <SelectOption value="custom" disabled>Choose a preset</SelectOption>
      {Object.keys(textPresets).map(name => <SelectOption key={name} value={name}>{name}</SelectOption>)}
    </Choice>
    <Choice tip={tips.font} value={layer.font.id} onChange={id => set('font', localFonts.find(font => font.id === id) ?? { id })}>
      {textFontGroups.map(group => <SelectGroup key={group} label={group}>
        {textFonts.filter(([, , category]) => group === category).map(([id, name]) => {
          const sample = samples[id];
          return <SelectOption key={id} value={id} label={name}>
            <span className="sr-only">{name}</span>
            <svg className="text-font-sample" width={sample.width} height="30" viewBox={`0 0 ${sample.width} 34`} aria-hidden="true">
              <path d={sample.path} fill="currentColor" />
            </svg>
          </SelectOption>;
        })}
      </SelectGroup>)}
      {localFonts.length > 0 && <SelectGroup label="On this device">
        {localFonts.map(({ id, name }) => <SelectOption key={id} value={id}>{name}</SelectOption>)}
      </SelectGroup>}
    </Choice>
    <FilePicker tip={tips.upload} buttonLabel={loadingFont ? 'Opening font…' : 'Choose font file'}
      accept=".ttf,.otf,.woff,.woff2" disabled={loadingFont} onFile={onUpload} />
    <div className="text-fields-pair">
      <Quantity tip={tips.size} value={layer.size} min={1} max={8192} suffix="px" onChange={next => set('size', next)} />
      <Choice tip={tips.weight} value={layer.weight} onChange={next => set('weight', next === '700' ? 700 : 400)}>
        <SelectOption value={400}>Regular</SelectOption><SelectOption value={700}>Bold</SelectOption>
      </Choice>
    </div>
    <div className="text-fields-pair">
      <OptionCheckbox tip={tips.italic} checked={layer.italic} onChange={event => set('italic', event.currentTarget.checked)} />
      <OptionCheckbox tip={tips.uppercase} checked={layer.uppercase} onChange={event => set('uppercase', event.currentTarget.checked)} />
    </div>
    <ColorField tip={tips.color} value={layer.color} onChange={next => set('color', next)} />
    <Quantity tip={tips.opacity} value={layer.opacity} min={0} max={100} suffix="%" onChange={next => set('opacity', next)} />
    <Choice tip={tips.alignment} value={layer.alignment} onChange={next => set('alignment', next as TextLayer['alignment'])}>
      <SelectOption value="left">Left</SelectOption><SelectOption value="center">Center</SelectOption><SelectOption value="right">Right</SelectOption>
    </Choice>
    <div className="text-fields-pair">
      <Quantity tip={tips.lineHeight} value={layer.lineHeight} min={.5} max={4} step={.1} suffix="×" onChange={next => set('lineHeight', next)} />
      <Quantity tip={tips.spacing} value={layer.spacing} min={-.2} max={1} step={.01} suffix="em" onChange={next => set('spacing', next)} />
    </div>
    <OptionCheckbox tip={tips.outline} checked={layer.outline} onChange={event => set('outline', event.currentTarget.checked)} />
    {layer.outline && <div className="option-fields text-effect">
      <ColorField tip={tips.outlineColor} value={layer.outlineColor} onChange={next => set('outlineColor', next)} />
      <Quantity tip={tips.outlineWidth} value={layer.outlineWidth} min={0} max={textEffectLimits.outlineWidth} suffix="px" step={.1} onChange={next => set('outlineWidth', next)} />
    </div>}
    <OptionCheckbox tip={tips.shadow} checked={layer.shadow} onChange={event => set('shadow', event.currentTarget.checked)} />
    {layer.shadow && <div className="option-fields text-effect">
      <ColorField tip={tips.shadowColor} value={layer.shadowColor} onChange={next => set('shadowColor', next)} />
      <Quantity tip={tips.shadowBlur} value={layer.shadowBlur} min={0} max={textEffectLimits.shadowBlur} suffix="px" step={.1} onChange={next => set('shadowBlur', next)} />
      <div className="text-fields-pair">
        <Quantity tip={tips.shadowX} value={layer.shadowX} min={-textEffectLimits.shadowOffset} max={textEffectLimits.shadowOffset} suffix="px" onChange={next => set('shadowX', next)} />
        <Quantity tip={tips.shadowY} value={layer.shadowY} min={-textEffectLimits.shadowOffset} max={textEffectLimits.shadowOffset} suffix="px" onChange={next => set('shadowY', next)} />
      </div>
    </div>}
    <OptionCheckbox tip={tips.background} checked={layer.background} onChange={event => set('background', event.currentTarget.checked)} />
    {layer.background && <div className="option-fields text-effect">
      <ColorField tip={tips.backgroundColor} value={layer.backgroundColor} onChange={next => set('backgroundColor', next)} />
      <Quantity tip={tips.backgroundOpacity} value={layer.backgroundOpacity} min={0} max={100} suffix="%" onChange={next => set('backgroundOpacity', next)} />
      <div className="text-fields-pair">
        <Quantity tip={tips.backgroundPadding} value={layer.backgroundPadding} min={0} max={textEffectLimits.background} suffix="px" onChange={next => set('backgroundPadding', next)} />
        <Quantity tip={tips.backgroundRadius} value={layer.backgroundRadius} min={0} max={textEffectLimits.background} suffix="px" onChange={next => set('backgroundRadius', next)} />
      </div>
    </div>}
    <div className="text-fields-pair">
      <Quantity tip={tips.x} value={layer.x} min={-65536} max={65536} step={.01} suffix="px" onChange={next => set('x', next)} />
      <Quantity tip={tips.y} value={layer.y} min={-65536} max={65536} step={.01} suffix="px" onChange={next => set('y', next)} />
    </div>
    <Quantity tip={tips.rotation} value={layer.rotation} min={-180} max={180} suffix="°" onChange={next => set('rotation', next)} />
  </div>;
}
