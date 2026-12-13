import { useId } from 'react';
import { ChoiceGroup } from '../../../components/ui/choice-group';
import { ColorField } from '../../../components/ui/color-field';
import { Notice } from '../../../components/ui/notice';
import { OptionInput } from '../../../components/ui/control-hint';
import { OptionCheckbox, OptionField, OptionLabel } from '../../../components/ui/option-tip';
import { Select, SelectOption } from '../../../components/ui/select';
import { Slider } from '../../../components/ui/slider';
import { useObjectUrl } from '../../../components/workspace/use-object-url';
import type { ImageToolContext } from './context';
import { positions, styles, type Settings } from './composition';
import { imageOptionTips } from './option-tips';
import './text-panel.css';

const tips = { ...imageOptionTips.combine, ...imageOptionTips.favicon };

function IconSample({ size, blob }: { size: number; blob?: Blob }) {
  const url = useObjectUrl(blob);
  return <figure className="grid justify-items-center gap-1">
    {/* eslint-disable-next-line @next/next/no-img-element -- Locally generated PNG. */}
    {url && <img className="checkerboard max-w-full" src={url} alt={size + ' px icon'} width={size} height={size} />}
    <figcaption>{size} px</figcaption>
  </figure>;
}

export default function CompositionPanel({ context }: { context: ImageToolContext }) {
  const id = useId();
  const { settings, change, kind, layout, ids, hasHidden, icons, error } = context.composition!;
  const update = (values: Partial<Settings>) => change({ ...settings, ...values });
  const range = (key: 'gap' | 'padding' | 'radius', max: number) => <div className="quality-field">
    <div className="option-value-label"><OptionLabel tip={tips[key]} /><output>{settings[key]}{key === 'gap' ? ' px' : '%'}</output></div>
    <Slider className="h-11" aria-label={tips[key][0]} min={0} max={max} value={[settings[key]]}
      onValueChange={([n]) => update({ [key]: n })} />
  </div>;
  return <div className="option-fields">
    {kind === 'combine' ? <>
      <div className="field">
        <OptionLabel tip={tips.layout} />
        <ChoiceGroup label="Layout" value={settings.layout} onChange={layout => update({ layout })}
          items={[{ value: 'side', label: 'Side by side' }, { value: 'stack', label: 'Stacked' }, { value: 'grid', label: 'Grid' }] as const} />
      </div>
      {settings.layout === 'grid' && <div className="field">
        <OptionLabel tip={tips.columns} htmlFor={id} />
        <Select id={id} value={String(settings.columns)} onValueChange={n => update({ columns: Number(n) })}>
          {[2, 3, 4, 5, 6].map(n => <SelectOption key={n} value={String(n)}>{n}</SelectOption>)}
        </Select>
      </div>}
      <div className="field">
        <OptionLabel tip={tips.size} />
        <ChoiceGroup label="Size" value={settings.size} onChange={size => update({ size })}
          items={[{ value: 'match', label: settings.layout === 'stack' ? 'Match width' : settings.layout === 'grid' ? 'Fit grid' : 'Match height' },
            { value: 'same', label: 'Same size' }] as const} />
        <p className="section-note">Same size gives every image identical dimensions. For exact pixels, use Resize first.</p>
      </div>
      {settings.size === 'same' && <div className="field">
        <OptionLabel tip={tips.fit} />
        <ChoiceGroup label="Image fit" value={settings.fit} onChange={fit => update({ fit })}
          items={[{ value: 'fill', label: 'Fill' }, { value: 'fit', label: 'Fit' }] as const} />
      </div>}
      {range('gap', 64)}
      <OptionCheckbox tip={tips.labels} checked={settings.labels} onChange={event => update({ labels: event.currentTarget.checked })} />
      {settings.labels && <>
        {ids.map((key, index) => {
          const label = 'Label ' + (index + 1);
          return <OptionField key={key} tip={[label, tips.caption[1]]} className="field grid">
            <OptionInput type="text" className="text-content placeholder:text-muted-foreground" placeholder={label}
              value={settings.captions[key] ?? ''} onChange={event => update({ captions: { ...settings.captions, [key]: event.currentTarget.value } })} />
          </OptionField>;
        })}
        <div className="field">
          <OptionLabel tip={tips.position} htmlFor={id + '-position'} />
          <Select id={id + '-position'} value={settings.position} onValueChange={value => update({ position: value as Settings['position'] })}>
            {positions.map(value => <SelectOption key={value} value={value}>{value}</SelectOption>)}
          </Select>
        </div>
        <div className="field">
          <OptionLabel tip={tips.style} htmlFor={id + '-style'} />
          <Select id={id + '-style'} value={settings.style} onValueChange={value => update({ style: value as Settings['style'] })}>
            {styles.map(value => <SelectOption key={value} value={value}>{value}</SelectOption>)}
          </Select>
        </div>
      </>}
    </> : range('padding', 30)}
    <div className="field">
      <OptionLabel tip={tips.background} />
      <ChoiceGroup label="Background" value={settings.transparent ? 'transparent' : 'color'}
        items={[{ value: 'transparent', label: 'Transparent' }, { value: 'color', label: 'Color' }] as const}
        onChange={mode => update({ transparent: mode === 'transparent' })} />
    </div>
    {!settings.transparent && <ColorField tip={tips.color} value={settings.color} onChange={color => update({ color })} />}
    {kind === 'favicon' ? <>
      {range('radius', 50)}
      <div className="flex items-center justify-around gap-2 text-xs">
        {[16, 32, 180].map((size, i) => <IconSample key={size} size={size} blob={icons?.[i]} />)}
      </div>
    </> : !layout ? <p role="status">{hasHidden ? 'Show at least 2 files to combine' : 'Add at least 2 images to combine'}</p> : <>
      <p className="setting-row">Output size <output>{layout.width} × {layout.height} px</output></p>
      {layout.capped && <Notice variant="warning">Scaled down to stay within 16,384 px per side and 100 megapixels.</Notice>}
    </>}
    {error && <Notice variant="error">{error}</Notice>}
  </div>;
}
