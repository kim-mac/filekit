import { useId, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Circle, Eye, EyeOff, Hash, Highlighter, Pen, Plus, Redo2, ScanSearch, Square, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { ColorField } from '../../../components/ui/color-field';
import { ControlHint } from '../../../components/ui/control-hint';
import { NumberInput } from '../../../components/ui/field-inputs';
import { OptionLabel, type OptionTipText } from '../../../components/ui/option-tip';
import { Toggle } from '../../../components/ui/toggle';
import type { ImageToolContext } from './context';
import { MarkupCanvas } from './markup-canvas';
import {
  badgeNumbers, clampMarkup, isRoundMarkup, maxMarkupItems, newMarkup, resizeMarkup,
  type MarkupItem, type MarkupKind, type MarkupOptions,
} from './markup-options';
import { imageOptionTips } from './option-tips';
import './markup-panel.css';

const kinds = [
  ['box', 'Box', Square], ['circle', 'Circle', Circle], ['arrow', 'Arrow', ArrowUpRight],
  ['highlight', 'Highlight', Highlighter], ['number', 'Number', Hash], ['magnify', 'Magnify', ScanSearch], ['pen', 'Pen', Pen],
] as const satisfies readonly (readonly [MarkupKind, string, LucideIcon])[];
const names = Object.fromEntries(kinds.map(([kind, name]) => [kind, name])) as Record<MarkupKind, string>;
const colors = [
  ['Red', '#e63946'], ['Orange', '#f97316'], ['Yellow', '#ffdf00'], ['Green', '#16a34a'],
  ['Blue', '#2563eb'], ['White', '#ffffff'], ['Black', '#000000'],
] as const;
const tips = imageOptionTips.markup;
const placements = [[.5, .5], [.69, .5], [.31, .5], [.5, .69], [.5, .31], [.69, .69], [.31, .31]] as const;

function Action({ label, icon: Icon, disabled, danger, onClick }: {
  label: string; icon: LucideIcon; disabled?: boolean; danger?: boolean; onClick: () => void;
}) {
  return <ControlHint text={label}>
    <Button type="button" variant="outline" size="icon-sm" className="markup-action" aria-label={label}
      data-tone={danger ? 'danger' : undefined} disabled={disabled} onClick={onClick}>
      <Icon aria-hidden />
    </Button>
  </ControlHint>;
}

function Quantity({ tip, value, min, max, step = 1, suffix = 'px', disabled, onChange }: {
  tip: OptionTipText; value: number; min: number; max: number; step?: number; suffix?: string;
  disabled: boolean; onChange: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  return <div className="field">
    <OptionLabel tip={tip} htmlFor={id} />
    <NumberInput id={id} min={min} max={Math.ceil(max * 100) / 100} step="any" suffix={suffix} disabled={disabled}
      value={draft ?? Number(value.toFixed(2))}
      onChange={event => setDraft(event.currentTarget.value)}
      onBlur={event => {
        const next = event.currentTarget.valueAsNumber;
        if (draft !== undefined && Number.isFinite(next)) {
          const bounded = clampMarkup(min + Math.round((next - min) / step) * step, min, max);
          if (bounded !== value) onChange(bounded);
        }
        setDraft(undefined);
      }}
      onKeyDown={event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        event.currentTarget.blur();
      }} />
  </div>;
}

type History = { past: readonly MarkupOptions[]; future: readonly MarkupOptions[] };
const emptyHistory: History = { past: [], future: [] };

export default function MarkupPanel({ value, context, onChange }: {
  value: MarkupOptions; context: ImageToolContext; onChange: (value: MarkupOptions) => void;
}) {
  const { items } = value;
  const { size, original, disabled, editKey, previewTarget, previewBlob, renderDraft } = context;
  const [revision, setRevision] = useState({ original, editKey });
  const [kind, setKind] = useState<MarkupKind>(context.markupKind ?? 'box');
  const [selection, setSelection] = useState<string>();
  const [history, setHistory] = useState(emptyHistory);
  const [defaults, setDefaults] = useState<Partial<Record<MarkupKind, Partial<MarkupItem>>>>({});
  if (revision.original !== original || revision.editKey !== editKey) {
    setRevision({ original, editKey });
    setSelection(undefined);
    setHistory(emptyHistory);
  }

  const enabled = Boolean(original && !disabled);
  const selected = items.find(item => item.id === selection);
  const numbers = badgeNumbers(items);
  const label = (item: MarkupItem) => item.kind === 'number' ? 'Number ' + numbers.get(item.id) : names[item.kind];
  const [x, y] = placements[items.filter(item => item.kind === kind).length % placements.length];
  const template = { ...newMarkup(kind, '', size, { x: x * size.width, y: y * size.height }), ...defaults[kind] };
  const style = selected ?? template;
  const canAdd = enabled && items.length < maxMarkupItems;
  const round = isRoundMarkup(style.kind);
  const target = previewTarget?.querySelector('.preview-media');

  function commit(next: readonly MarkupItem[], id?: string) {
    if (!enabled) return;
    setHistory({ past: [...history.past.slice(-49), value], future: [] });
    setSelection(id);
    onChange({ items: next });
  }

  function update(item: MarkupItem) {
    commit(items.map(other => other.id === item.id ? item : other), item.id);
  }

  function addAndSelect(item: MarkupItem) {
    if (!canAdd) return;
    context.resumeDrawing?.();
    const id = crypto.randomUUID();
    commit([...items, { ...item, id }], id);
  }

  function remove(id: string) {
    const rest = items.filter(item => item.id !== id);
    commit(rest, selection === id ? rest.at(-1)?.id : selection);
  }

  function stepHistory(redo: boolean) {
    const from = redo ? history.future : history.past;
    const next = from.at(-1);
    if (!enabled || !next) return;
    setHistory(redo ? { past: [...history.past, value], future: from.slice(0, -1) }
      : { past: from.slice(0, -1), future: [...history.future, value] });
    if (!next.items.some(item => item.id === selection)) setSelection(next.items.at(-1)?.id);
    onChange(next);
  }

  function shortcuts(event: KeyboardEvent<HTMLDivElement>) {
    if (!enabled || event.defaultPrevented || (event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable]'))) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y') &&
      (history.past.length || history.future.length)) {
      event.preventDefault();
      stepHistory(event.shiftKey || key === 'y');
    }
  }

  function changeStyle(change: Partial<MarkupItem>) {
    if (selected) update({ ...selected, ...change });
    else setDefaults({ ...defaults, [kind]: { ...defaults[kind], ...change } });
  }

  function quantity(tip: OptionTipText, value: number, min: number, max: number, onChange: (value: number) => void,
    suffix?: string, step?: number, disabled = !enabled) {
    return <Quantity tip={tip} value={value} min={min} max={max} suffix={suffix} step={step} disabled={disabled} onChange={onChange} />;
  }

  function position(axis: 'x' | 'y', next: number) {
    if (selected) update({ ...selected, box: { ...selected.box, [axis]: next } });
  }

  return <div className="option-fields markup-panel" onKeyDown={shortcuts}>
    <fieldset aria-label="Markup type">
      <legend><OptionLabel tip={tips.kind} /></legend>
      <div className="markup-picker">
        {kinds.map(([id, name, Icon]) => <Toggle key={id} type="button" variant="outline" pressed={id === kind}
          disabled={!enabled} onPressedChange={() => { setKind(id); setSelection(undefined); context.resumeDrawing?.(); }}>
          <Icon aria-hidden />{name}
        </Toggle>)}
      </div>
    </fieldset>
    <div className="markup-actions">
      <Button type="button" variant="outline" className="markup-add" disabled={!canAdd} onClick={() => addAndSelect(template)}>
        <Plus aria-hidden /> Add item
      </Button>
      <Action label="Undo markup edit" icon={Undo2} disabled={!enabled || !history.past.length} onClick={() => stepHistory(false)} />
      <Action label="Redo markup edit" icon={Redo2} disabled={!enabled || !history.future.length} onClick={() => stepHistory(true)} />
    </div>
    {!!items.length && <fieldset className="markup-items">
      <legend><OptionLabel tip={tips.items} /></legend>
      <ol role="list" aria-label="Markup items">
        {items.map(item => <li key={item.id} data-selected={item.id === selection}>
          <Button type="button" variant="ghost" className="markup-item-select" aria-pressed={item.id === selection}
            disabled={!enabled} onClick={() => setSelection(item.id)}>{label(item)}</Button>
          <div className="markup-actions">
            <Action label={item.hidden ? 'Show item' : 'Hide item'} icon={item.hidden ? EyeOff : Eye} disabled={!enabled}
              onClick={() => commit(items.map(other => other.id === item.id ? { ...item, hidden: !item.hidden } : other), selection)} />
            <Action label="Delete item" icon={Trash2} disabled={!enabled} danger onClick={() => remove(item.id)} />
          </div>
        </li>)}
      </ol>
    </fieldset>}
    <div key={selected?.id ?? kind} className="option-fields">
      <fieldset>
        <legend><OptionLabel tip={tips.color} /></legend>
        <div className="markup-swatches">
          {colors.filter(([name]) => name !== 'Yellow' || style.kind === 'highlight').map(([name, color]) =>
            <Toggle key={color} type="button" variant="outline" aria-label={name}
            hint={name} pressed={style.color === color} disabled={!enabled}
            onPressedChange={() => changeStyle({ color })}><span style={{ backgroundColor: color }} /></Toggle>)}
        </div>
        <ColorField tip={tips.customColor} disabled={!enabled} value={style.color}
          onChange={color => changeStyle({ color })} />
      </fieldset>
      <div className="markup-pair">
        {quantity(style.kind === 'number' ? tips.digitThickness : tips.thickness,
          style.thickness, 1, 512, thickness => changeStyle({ thickness }))}
        {quantity(tips.opacity, style.opacity, 0, 100, opacity => changeStyle({ opacity }), '%')}
      </div>
      {style.kind === 'box' && quantity(tips.radius, style.radius, 0, 1024, radius => changeStyle({ radius }))}
      {style.kind === 'arrow' && quantity(tips.head, style.headSize, 1, 1024, headSize => changeStyle({ headSize }))}
      {style.kind === 'magnify' && quantity(tips.zoom, style.zoom, 1.5, 4, zoom => changeStyle({ zoom }), '×', .1)}
      {selected && <>
        <div className="markup-pair">
          {quantity(tips.x, style.box.x, 0, size.width - style.box.width, next => position('x', next))}
          {quantity(tips.y, style.box.y, 0, size.height - style.box.height, next => position('y', next))}
        </div>
        <div className="markup-pair">
          {quantity(round ? tips.size : tips.width, style.box.width, 1,
            Math.min(size.width - style.box.x, round ? size.height - style.box.y : Infinity),
            width => update(resizeMarkup(selected, width, style.box.height, size)))}
          {!round && quantity(tips.height, style.box.height, 1, size.height - style.box.y,
            height => update(resizeMarkup(selected, style.box.width, height, size)))}
        </div>
        {style.kind === 'magnify' && <div className="markup-pair">
          {quantity(tips.sourceX, style.source.x, 0, size.width, x => update({ ...selected, source: { ...style.source, x } }))}
          {quantity(tips.sourceY, style.source.y, 0, size.height, y => update({ ...selected, source: { ...style.source, y } }))}
        </div>}
      </>}
    </div>
    <p className="section-note">Drag on the image or use Add item. Items stay editable until you select Apply markup.</p>
    {items.length === maxMarkupItems && <p className="section-note" role="status">Apply or delete an item to add more markup.</p>}
    {target && previewBlob && createPortal(<MarkupCanvas key={editKey} size={size}
      source={previewBlob} items={items} selected={selected?.id} template={template} enabled={enabled} canAdd={canAdd}
      renderDraft={renderDraft} label={label} onSelect={setSelection} onChange={update} onRemove={remove} onAdd={addAndSelect} />, target)}
  </div>;
}
