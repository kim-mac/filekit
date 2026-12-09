import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Copy, Eye, EyeOff, Pencil, Plus, Redo2, Trash2, Undo2, type LucideIcon } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { DisabledOptions, NativeOption, useDisabledReason } from '../../../components/ui/control-hint';
import { Notice } from '../../../components/ui/notice';
import { OptionLabel } from '../../../components/ui/option-tip';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../components/ui/tooltip';
import type { ImageToolContext } from './context';
import { imageOptionTips } from './option-tips';
import TextCanvas from './text-canvas';
import TextStyleFields from './text-style-fields';
import { clamp, defaultTextLayer, maxTextFontBytes, maxTextLayers, maxTextLength, scaledTextEffects, type TextFont, type TextLayer, type TextOptions } from './text-options';
import './text-panel.css';

function Action({ label, icon: Icon, disabled, danger, onClick }: {
  label: string; icon: LucideIcon; disabled?: boolean; danger?: boolean; onClick: () => void;
}) {
  return <Tooltip>
    <TooltipTrigger asChild>
      <Button type="button" variant="outline" className="text-action" size="icon-sm" aria-label={label}
        data-tone={danger ? 'danger' : undefined} disabled={disabled} onClick={onClick}><Icon aria-hidden /></Button>
    </TooltipTrigger>
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>;
}

function ContentField({ layer, onChange }: { layer: TextLayer; onChange: (layer: TextLayer) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<string>();
  return <div className="field">
    <OptionLabel htmlFor={id} tip={imageOptionTips.text.content} />
    <NativeOption>
      <textarea id={id} rows={2} maxLength={maxTextLength} className="text-content" value={draft ?? layer.text}
        onChange={event => setDraft(event.currentTarget.value)}
        onBlur={() => {
          if (draft !== undefined && draft !== layer.text) onChange({ ...layer, text: draft });
          setDraft(undefined);
        }}
        onKeyDown={event => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') event.currentTarget.blur();
        }} />
    </NativeOption>
  </div>;
}

type Props = { value: TextOptions; context: ImageToolContext; onChange: (value: TextOptions) => void };
type History = { past: readonly TextOptions[]; future: readonly TextOptions[] };
const initialHistory: History = { past: [], future: [] };

export default function TextPanel({ value, context, onChange }: Props) {
  const [revision, setRevision] = useState(context.textRevision);
  const [history, setHistory] = useState(initialHistory);
  const [selection, setSelection] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [status, setStatus] = useState<Record<string, string>>({});
  const [fontError, setFontError] = useState('');
  const [loadingFont, setLoadingFont] = useState(false);
  const uploadRequest = useRef<symbol | undefined>(undefined);
  const latest = useRef({ value, context });
  latest.current = { value, context };
  useEffect(() => () => { uploadRequest.current = undefined; }, []);
  if (revision !== context.textRevision) {
    setRevision(context.textRevision);
    setHistory(initialHistory);
    setEditing(undefined);
    setSelection(undefined);
    setFontError('');
    setStatus({});
  }
  const layers = value.layers;
  const layer = layers.find(layer => layer.id === selection) ?? layers.at(-1);
  const enabled = Boolean(context.original && !context.disabled);
  const reason = useDisabledReason();
  const style = layer ?? defaultTextLayer;
  const target = context.previewTarget?.querySelector('.preview-media');
  const setLayerStatus = useCallback((id: string, message: string) => setStatus(previous =>
    (previous[id] ?? '') === message ? previous : { ...previous, [id]: message }), []);

  function commit(next: readonly TextLayer[], selected?: string) {
    if (!enabled) return;
    setHistory({ past: [...history.past.slice(-49), value], future: [] });
    onChange({ layers: next });
    setSelection(selected);
  }
  function update(next: TextLayer) {
    commit(layers.map(item => item.id === next.id ? next : item), next.id);
  }
  function stepHistory(bool: boolean) {
    const from = bool ? history.future : history.past;
    const last = from.at(-1);
    if (!enabled || !last) return;
    setEditing(undefined);
    setHistory(bool ? { past: [...history.past, value], future: from.slice(0, -1) }
      : { past: from.slice(0, -1), future: [...history.future, value] });
    onChange(last);
  }
  function add() {
    if (!enabled || layers.length >= maxTextLayers) return;
    const { width, height } = context.size;
    const id = crypto.randomUUID();
    const size = Math.round(clamp(Math.min(width, height) * .11, 6, 8192));
    commit([...layers, {
      ...defaultTextLayer, id, x: width / 2, y: height * (layers.length % 2 ? .68 : .5), size,
      ...scaledTextEffects(defaultTextLayer, size),
    }], id);
    setEditing(id);
  }
  function duplicate() {
    if (!layer || layers.length >= maxTextLayers) return;
    const id = crypto.randomUUID();
    const offset = Math.max(2, Math.round(layer.size / 4));
    commit([...layers, { ...layer, id, x: Math.min(context.size.width, layer.x + offset), y: Math.min(context.size.height, layer.y + offset) }], id);
  }
  function remove(id: string) {
    const rest = layers.filter(item => item.id !== id);
    if (editing === id) setEditing(undefined);
    commit(rest, layer?.id === id ? rest.at(-1)?.id : layer?.id);
  }
  function reorder(index: number, direction: number) {
    const next = [...layers];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    commit(next, next[index + direction].id);
  }
  async function upload(file: File) {
    if (!layer || loadingFont || !context.shapeText || !context.addTextFont) return;
    setFontError('');
    if (!/\.(?:ttf|otf|woff2?)$/i.test(file.name) || !file.size || file.size > maxTextFontBytes) {
      setFontError('Choose a TTF, OTF, WOFF, or WOFF2 font under 12 MB.');
      return;
    }
    const id = Symbol();
    uploadRequest.current = id;
    const textRevision = context.textRevision;
    const font: TextFont = { id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ''), blob: file };
    setLoadingFont(true);
    try {
      await context.shapeText({ ...defaultTextLayer, font });
      if (uploadRequest.current !== id) return;
      context.addTextFont(font);
      if (latest.current.context.textRevision !== textRevision || latest.current.context.disabled) return;
      const current = latest.current.value.layers.find(item => item.id === layer.id);
      if (current) {
        setHistory(previous => ({ past: [...previous.past.slice(-49), latest.current.value], future: [] }));
        onChange({ layers: latest.current.value.layers.map(item => item.id === current.id ? { ...item, font } : item) });
      }
    } catch (error) {
      if (uploadRequest.current === id) setFontError(error instanceof Error ? error.message : 'Could not open this font.');
    } finally {
      if (uploadRequest.current === id) setLoadingFont(false);
    }
  }
  function shortcuts(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target;
    if (!enabled || event.defaultPrevented || (target instanceof Element &&
      target.closest('input, textarea, select, [contenteditable], [role=combobox], [role=listbox]'))) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(key)) {
      if (!history.past.length && !history.future.length) return;
      event.preventDefault();
      stepHistory(event.shiftKey || key === 'y');
      return;
    }
    if (!layer || !(target instanceof Element) || !target.closest('[data-text-position]')) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      remove(layer.id);
    }
    if (event.key.startsWith('Arrow') && !event.altKey) {
      event.preventDefault();
      const delta = event.shiftKey ? 10 : 1;
      update({
        ...layer, x: clamp(layer.x + (event.key === 'ArrowLeft' ? -delta : event.key === 'ArrowRight' ? delta : 0), 0, context.size.width),
        y: clamp(layer.y + (event.key === 'ArrowUp' ? -delta : event.key === 'ArrowDown' ? delta : 0), 0, context.size.height),
      });
    }
  }
  const selectLayer = (id?: string) => { setSelection(id); if (editing !== id) setEditing(undefined); };
  const editLayer = (id: string) => { setSelection(id); setEditing(id); };

  return <div className="option-fields text-panel" onKeyDown={shortcuts}>
    <div className="text-actions" role="group" aria-label="Text layer actions">
      <Button type="button" variant="outline" className="text-add" disabled={!enabled || layers.length >= maxTextLayers}
        onClick={add}><Plus aria-hidden /> Add text layer</Button>
      <Action label="Undo text edit" icon={Undo2} disabled={!enabled || !history.past.length} onClick={() => stepHistory(false)} />
      <Action label="Redo text edit" icon={Redo2} disabled={!enabled || !history.future.length} onClick={() => stepHistory(true)} />
    </div>
    {layers.length > 0 && <div className="text-layer-list">
      <h4>Layers</h4>
      <ol aria-label="Text layers">
        {layers.map((item, index) => {
          const label = item.text.trim().replace(/\s+/g, ' ') || 'Empty text';
          return <li key={item.id} data-selected={item.id === layer?.id}>
            <button type="button" className="text-layer-select" title={label} aria-pressed={item.id === layer?.id}
              onClick={() => selectLayer(item.id)} disabled={!enabled}>{label}</button>
            <div className="text-layer-actions">
              <Action label={item.hidden ? 'Show layer' : 'Hide layer'} icon={item.hidden ? EyeOff : Eye} disabled={!enabled}
                onClick={() => update({ ...item, hidden: !item.hidden })} />
              <Action label="Move layer forward" icon={ChevronUp} disabled={!enabled || index === layers.length - 1}
                onClick={() => reorder(index, 1)} />
              <Action label="Move layer backward" icon={ChevronDown} disabled={!enabled || index === 0}
                onClick={() => reorder(index, -1)} />
              <Action label="Delete layer" icon={Trash2} disabled={!enabled} danger onClick={() => remove(item.id)} />
            </div>
          </li>;
        }).reverse()}
      </ol>
    </div>}
    {layer && <div className="text-actions">
      <Button type="button" variant="outline" disabled={!enabled || layer.hidden} onClick={() => editLayer(layer.id)}>
        <Pencil aria-hidden /> Edit on canvas
      </Button>
      <Action label="Duplicate layer" icon={Copy} disabled={!enabled || layers.length >= maxTextLayers} onClick={duplicate} />
    </div>}
    <div className="option-fields text-layer-settings">
      {!layer && context.original && <p className="section-note">Add a layer to change its text and style.</p>}
      <DisabledOptions reason={reason ?? (!layer ? 'Add a text layer to change this setting.' : undefined)}>
        <ContentField key={`content-${style.id}`} layer={style} onChange={update} />
        <TextStyleFields key={style.id} layer={style} localFonts={context.textFonts ?? []} loadingFont={loadingFont}
          onUpload={file => void upload(file)} onChange={update} />
      </DisabledOptions>
    </div>
    {fontError && <Notice variant="error" onDismiss={() => setFontError('')}>{fontError}</Notice>}
    {layer && status[layer.id] && <Notice variant="warning">{status[layer.id]}</Notice>}
    <p className="section-note">Text stays editable until you select Apply text. After that, it becomes part of the image.</p>
    {target && context.shapeText && createPortal(<TextCanvas size={context.size} layers={layers} selection={layer?.id} editing={editing}
      disabled={!enabled} shapeText={context.shapeText} onStatus={setLayerStatus} onSelect={selectLayer} onEdit={editLayer} onChange={update}
      onEditDone={(item, text) => {
        if (text !== undefined && text !== item.text) update({ ...item, text });
        setEditing(undefined);
      }} />, target)}
  </div>;
}
