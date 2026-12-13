import { useId } from 'react';
import { ChoiceGroup } from '../../../components/ui/choice-group';
import { ColorField } from '../../../components/ui/color-field';
import { Notice } from '../../../components/ui/notice';
import { OptionInput } from '../../../components/ui/control-hint';
import { OptionCheckbox, OptionField, OptionLabel } from '../../../components/ui/option-tip';
import { Select, SelectOption } from '../../../components/ui/select';
import { Slider } from '../../../components/ui/slider';
import { NumberInput } from '../../../components/ui/field-inputs';
import { positions, styles } from '../image/composition';
import { buildCombineGraph, combineDefaults, type CombineSettings as Settings } from '../../video/combine';
import { hasAudio, videoDuration } from '../../video/model';
import { combineTips as tips } from './option-tips';
import type { VideoToolContext } from './index';
import '../image/text-panel.css';

export default function CombinePanel({ context }: { context: VideoToolContext }) {
  const id = useId();
  const { clips = [], options = combineDefaults, change } = context.combine ?? {};
  const ids = clips.slice(0, 4).map(clip => clip.id);
  const plan = buildCombineGraph(clips, options);
  const settings = { ...options, layout: plan?.layout ?? (options.layout === 'grid' ? 'side' : options.layout) };
  const update = (values: Partial<Settings>) => change?.({ ...settings, ...values });
  const audio = ids.includes(settings.audio) || settings.audio === 'mix' ? settings.audio : 'none';
  return <div className="option-fields" data-video-combine>
    {clips.length > 4 && <Notice>Using the first 4 visible videos in Files order.</Notice>}
    <div className="field">
      <OptionLabel tip={tips.layout} />
      <ChoiceGroup label="Layout" value={settings.layout} onChange={layout => update({ layout })}
        items={[{ value: 'side', label: 'Side by side' }, { value: 'stack', label: 'Stacked' }, { value: 'grid', label: 'Grid 2×2', disabled: ids.length < 3 }] as const} />
    </div>
    <div className="field">
      <OptionLabel tip={tips.size} />
      <ChoiceGroup label="Size" value={settings.size} onChange={size => update({ size })}
        items={[{ value: 'match', label: settings.layout === 'stack' ? 'Match width' : settings.layout === 'grid' ? 'Fit grid' : 'Match height' },
          { value: 'same', label: 'Same size' }] as const} />
      <p className="section-note">Same size gives every clip identical dimensions.</p>
    </div>
    {settings.size === 'same' && <div className="field">
      <OptionLabel tip={tips.fit} />
      <ChoiceGroup label="Video fit" value={settings.fit} onChange={fit => update({ fit })}
        items={[{ value: 'fill', label: 'Fill' }, { value: 'fit', label: 'Fit' }] as const} />
    </div>}
    <div className="quality-field">
      <div className="option-value-label"><OptionLabel tip={tips.gap} /><output>{settings.gap} px</output></div>
      <Slider className="h-11" aria-label="Gap" min={0} max={64} value={[settings.gap]} onValueChange={([gap]) => update({ gap })} />
    </div>
    <ColorField tip={tips.background} value={settings.color} onChange={color => update({ color })} />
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
    <div className="field">
      <OptionLabel tip={tips.length} />
      <ChoiceGroup label="Length" value={settings.length} onChange={length => update({ length })}
        items={[{ value: 'shortest', label: 'Shortest' }, { value: 'longest', label: 'Longest' }] as const} />
    </div>
    {ids.map((key, i) => {
      const max = Math.max(0, (Math.ceil(videoDuration(clips[i].state) * 10) - 1) / 10);
      return <div className="setting-row" key={key}>
        <OptionLabel tip={['Clip ' + (i + 1) + ' start offset', tips.offset[1]]} htmlFor={id + key} />
        <NumberInput id={id + key} suffix="s" min={0} max={max} step={0.1} value={Math.min(max, settings.offsets[key] ?? 0)}
          onChange={event => update({ offsets: { ...settings.offsets, [key]: Math.min(max, Math.max(0, Number(event.target.value))) } })} />
      </div>;
    })}
    <div className="field">
      <OptionLabel tip={tips.audio} htmlFor={id + '-audio'} />
      <Select id={id + '-audio'} value={audio} onValueChange={audio => update({ audio })}>
        <SelectOption value="none">No audio</SelectOption>
        {ids.map((key, i) => <SelectOption key={key} value={key} disabled={!hasAudio(clips[i].state)}>Clip {i + 1}</SelectOption>)}
        <SelectOption value="mix">Mix all</SelectOption>
      </Select>
    </div>
    {!plan ? <p role="status">Show at least 2 videos to combine</p> :
      <p className="setting-row">Output size <output>{plan.width} × {plan.height} px</output></p>}
  </div>;
}
