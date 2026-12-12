import { Button } from '../../../components/ui/button';
import { ChoiceGroup } from '../../../components/ui/choice-group';
import { ColorField } from '../../../components/ui/color-field';
import { FilePicker } from '../../../components/ui/field-inputs';
import { OptionCheckbox, OptionField, OptionLabel, OptionTip } from '../../../components/ui/option-tip';
import { Select, SelectOption } from '../../../components/ui/select';
import { Slider } from '../../../components/ui/slider';
import type { SocialOptions } from '../../social/options';
import { instagramTileSizes, postCardSizes, type SocialTool } from '../../social/presets';
import { gradientPresets, type BeautifyOptions } from '../image/beautify-options';
import { formatDimensions } from '../image/size-estimate';
import type { SocialToolContext } from './index';
import { socialOptionTips as tips } from './option-tips';

const tileChoices = [{ value: 'portrait', label: 'Portrait' }, { value: 'square', label: 'Square' }] as const;
const cardLabels = { post: 'X post', portrait: 'Portrait', square: 'Square' };
const backgroundChoices = { gradient: 'Gradient', solid: 'Solid color', image: 'Blurred screenshot', 'custom-image': 'Custom image' } as const;

export function SocialOptionsPanel({ value, context, preset }: { value: SocialOptions; context: SocialToolContext; preset: SocialTool }) {
  const { disabled, update } = context;
  if (value.kind === 'card') {
    const { style } = value;
    const changeStyle = (change: Partial<BeautifyOptions>) => update({ ...value, style: { ...style, ...change } });
    return <>
      <OptionField tip={tips.cardSize}>
        <Select value={value.size} disabled={disabled} onValueChange={size => update({ ...value, size: size as typeof value.size })}>
          {Object.entries(cardLabels).map(([key, label]) => <SelectOption key={key} value={key}>{label}</SelectOption>)}
        </Select>
      </OptionField>
      <p className="section-note">{formatDimensions(postCardSizes[value.size])}</p>
      <OptionField tip={tips.cardBackground}>
        <Select value={style.background} disabled={disabled} onValueChange={background =>
          changeStyle({ background: background as keyof typeof backgroundChoices })}>
          {Object.entries(backgroundChoices).map(([key, label]) => <SelectOption key={key} value={key}>{label}</SelectOption>)}
        </Select>
      </OptionField>
      {style.background === 'solid' && <ColorField tip={tips.color} value={style.solid} disabled={disabled}
        onChange={solid => changeStyle({ solid })} />}
      {style.background === 'gradient' && <OptionField tip={tips.gradient}>
        <Select value={style.preset} disabled={disabled} onValueChange={preset => changeStyle({ preset: preset as keyof typeof gradientPresets })}>
          {Object.keys(gradientPresets).map(preset => <SelectOption key={preset} value={preset}>{preset}</SelectOption>)}
        </Select>
      </OptionField>}
      {style.background === 'custom-image' && <FilePicker tip={tips.custom} disabled={disabled} accept="image/*,.heif,.heic"
        buttonLabel={style.customImage ? 'Replace background image' : 'Choose background image'}
        onFile={file => changeStyle({ customImage: { id: crypto.randomUUID(), blob: file } })} />}
      {(['padding', 'radius'] as const).map((key) => <div key={key} className="field">
        <div className="option-value-label"><OptionLabel tip={tips[key]} /><output>{style[key]} px</output></div>
        <Slider className="h-9" aria-label={tips[key][0]} value={[style[key]]} min={0} max={key === 'padding' ? 256 : 128}
          onValueChange={([amount]) => changeStyle({ [key]: amount })} disabled={disabled} />
      </div>)}
      <OptionCheckbox tip={tips.shadow} checked={style.shadow !== 'none'} disabled={disabled}
        onChange={event => changeStyle({ shadow: event.currentTarget.checked ? 'medium' : 'none' })} />
    </>;
  }
  return <>
    {value.kind === 'grid' && <OptionField tip={tips.grid}>
      <Select value={String(value.rows)} disabled={disabled} onValueChange={rows => update({ ...value, rows: Number(rows) as typeof value.rows })}>
        {[1, 2, 3].map(rows => <SelectOption key={rows} value={String(rows)}>3 × {rows}</SelectOption>)}
      </Select>
    </OptionField>}
    {value.kind === 'carousel' && <OptionField tip={tips.count}>
      <Select value={String(value.count)} disabled={disabled} onValueChange={count => update({ ...value, count: count === 'auto' ? count : Number(count) })}>
        <SelectOption value="auto">Auto</SelectOption>
        {Array.from({ length: 9 }, (_, i) => <SelectOption key={i} value={String(i + 2)}>{i + 2}</SelectOption>)}
      </Select>
    </OptionField>}
    {(value.kind === 'grid' || value.kind === 'carousel') && <fieldset>
      <OptionLabel tip={value.kind === 'grid' ? tips.tile : tips.slide} />
      <ChoiceGroup label={value.kind === 'grid' ? 'Tile size' : 'Slide size'} items={tileChoices} value={value.shape}
        onChange={shape => update({ ...value, shape })} disabled={disabled} />
      <p className="section-note social-size-hint">{formatDimensions(instagramTileSizes[value.shape])}</p>
    </fieldset>}
    <fieldset>
      <OptionLabel tip={tips.mode} />
      <ChoiceGroup label="Mode" items={[{ value: 'fill', label: 'Fill' }, { value: 'fit', label: 'Fit' }] as const}
        value={value.mode} onChange={mode => update({ ...value, mode })} disabled={disabled} />
      {preset.kind === 'size' && <p className="section-note social-size-hint">{formatDimensions(preset)}</p>}
    </fieldset>
    {value.mode === 'fit' && <>
      <OptionField tip={tips.background}>
        <Select value={value.background} disabled={disabled}
          onValueChange={background => update({ ...value, background: background as typeof value.background })}>
          <SelectOption value="blur">Blurred image</SelectOption><SelectOption value="solid">Solid color</SelectOption>
        </Select>
      </OptionField>
      {value.background === 'solid' && <ColorField tip={tips.color} value={value.color} disabled={disabled}
        onChange={color => update({ ...value, color })} />}
    </>}
    {value.kind === 'size' && <>
      <OptionCheckbox tip={tips.safeZone} checked={value.safeZone} disabled={disabled}
        onChange={event => update({ ...value, safeZone: event.currentTarget.checked })} />
      <div className="option-label">
        <Button type="button" variant="outline" disabledReason={disabled ? 'Add an image first.' : !context.applyToAll ? 'Add another image to apply this preset to all.' : undefined}
          onClick={context.applyToAll}>Apply to all</Button>
        <OptionTip tip={tips.batch} />
      </div>
    </>}
  </>;
}
