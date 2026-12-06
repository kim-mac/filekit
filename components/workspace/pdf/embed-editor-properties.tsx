import { useAnnotation, useAnnotationProperties, type Annotation, type AnnotationPatch } from '@embedpdf/react/annotation';
import { CalendarDays, Check, Circle, Copy, Layers, Settings2, Trash2, Type, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { fontFaces, pathsOverlay, textFonts, type Overlay } from '../../../lib/tools/pdf/overlay';
import type { PdfWorkerApi } from '../../../lib/workers/pdf/types';
import { Button } from '../../ui/button';
import { Notice } from '../../ui/notice';
import { Select, SelectOption } from '../../ui/select';
import { OptionCheckbox, OptionField, OptionLabel, type OptionTipText } from '../../ui/option-tip';
import { pdfOptionTips } from '../../../lib/tools/pdf/option-tips';
import { formTextSize, isFormText, type FormMark, type FormTyping } from './embed-editor-form-typing';
import { ScrollArea } from '../../ui/scroll-area';
import { IconButton, type EditorPanel, type InsertTool } from './embed-editor-toolbar';
import { SignatureControls, type Signature } from './pdf-signatures';
import styles from './embed-editor.module.css';

type Panel = EditorPanel;
type Run = (action: () => Promise<unknown>, message: string) => void;
const palette = [
  ['Black', '#252525'], ['Gray', '#696969'], ['White', '#ffffff'], ['Blue', '#216795'], ['Gold', '#ffe16a'],
];
const labels: Record<string, string> = {
  'free-text': 'Text', highlight: 'Highlight', underline: 'Underline', strikeout: 'Strikethrough',
  ink: 'Freehand draw', square: 'Rectangle', circle: 'Ellipse', line: 'Line', arrow: 'Arrow',
  redact: 'Redactions', forms: 'Forms', 'type-on-form': 'Type on form', image: 'Insert image', signature: 'Signature',
  check: 'Checkmark stamp', cross: 'X stamp', date: 'Date stamp', stamp: 'Stamp',
};
const tips = pdfOptionTips.edit;

function Numeric({ tip, value, min, max, step, change }: {
  tip: OptionTipText; value: number; min?: number; max?: number; step?: number; change: (value: number) => void;
}) {
  const formatted = Math.round(value * 100) / 100;
  return <OptionField tip={tip}><input key={formatted} type="number" step={step ?? 'any'}
    defaultValue={formatted} min={min} max={max} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
    onBlur={event => {
      const input = event.currentTarget;
      if (input.validity.valid && input.value && input.valueAsNumber !== formatted) change(input.valueAsNumber);
      else input.value = String(formatted);
    }} /></OptionField>;
}

function Colors({ tip, value, none, change }: {
  tip: OptionTipText; value: unknown; none?: boolean; change: (value: string | null) => void;
}) {
  const [label] = tip;
  return <div className={styles.colors} role="group" aria-label={label}>
    <OptionLabel tip={tip} />
    <div>
      {palette.map(([name, color]) => <button key={color} type="button" aria-label={`${name} ${label.toLowerCase()}`}
        title={name} aria-pressed={value === color} style={{ background: color }} onClick={() => change(color)} />)}
      {none && <button type="button" aria-label={`No ${label.toLowerCase()}`} title="None" aria-pressed={value === null}
        onClick={() => change(null)}>×</button>}
      <label className={styles.customColor} title={`Custom ${label.toLowerCase()}`}>
        <input type="color" aria-label={`Custom ${label.toLowerCase()}`}
          value={typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : '#252525'}
          onChange={event => change(event.target.value)} />
      </label>
    </div>
  </div>;
}

function InsertProperties({ panel, prepareImage, insert, run }: {
  panel: InsertTool; prepareImage: PdfWorkerApi['prepareImage']; insert: (object: Overlay, subject: string) => Promise<void>; run: Run;
}) {
  const [placement, setPlacement] = useState<Signature>();
  const [busy, setBusy] = useState(false);
  const [imageError, setImageError] = useState('');
  if (panel === 'signature') return <SignatureControls editor={{
    placement, loadImage: prepareImage, setPlacement(value) {
      setPlacement(value);
      if (value) run(() => insert(value, 'Signature'), 'Could not prepare this signature. Try another signature.');
    },
  }} />;
  if (panel === 'image') return <>
    <OptionField className="field pdf-field" tip={tips.stampImage}>
      <input type="file" accept="image/*" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true);
        setImageError('');
        void (async () => {
          const result = await prepareImage(file, false);
          await insert({ id: '', kind: 'image', image: result.image, box: { x: 0, y: 0, ...result.size } }, 'Image');
        })().catch(() => setImageError('Could not open the stamp image. Try a PNG or JPG.')).finally(() => setBusy(false));
      }} />
    </OptionField>
    {busy && <span role="status">Preparing image…</span>}
    {imageError && <span role="alert">{imageError}</span>}
  </>;
  const date = panel === 'date';
  const text = date ? new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date()) : panel === 'check' ? '✓' : '×';
  const mark = panel === 'check' ? [[{ x: 0, y: 9 }, { x: 8, y: 1 }, { x: 24, y: 20 }]]
    : [[{ x: 0, y: 0 }, { x: 18, y: 18 }], [{ x: 0, y: 18 }, { x: 18, y: 0 }]];
  const stamp: Overlay = date ? {
    id: '', kind: 'text', text, box: { x: 0, y: 0, width: 148, height: 30 },
    font: 'lato', bold: true, size: 15, align: 'center', color: '#252525',
  } : pathsOverlay('', 'pen', mark, '#252525', 3);
  return <>
    <p className={styles.stampSample}>{text}</p>
    <Button onClick={() => run(() => insert(stamp, labels[panel]), 'Could not prepare this stamp.')}>Place stamp</Button>
  </>;
}

export function EditorProperties({
  activeTool, panel, selected, current, prepareImage, insert, pending, fields, xfa, flatten, setFlatten,
  lock, confirm, close, addText, typeOnForm, typing, run, update,
}: {
  activeTool: string; panel?: Panel; selected?: Annotation; current: number;
  prepareImage: PdfWorkerApi['prepareImage']; insert: (object: Overlay, subject: string) => Promise<void>;
  pending: number; fields: number; xfa: boolean; flatten: boolean; setFlatten: (value: boolean) => void;
  lock: boolean; confirm: () => void; close: () => void; addText: () => Promise<void>; run: Run; update: (value: AnnotationPatch) => void;
  typeOnForm: (mark?: FormMark) => void; typing: FormTyping;
}) {
  const annotation = useAnnotation();
  const style = useAnnotationProperties(selected ? undefined : activeTool);
  const [expanded, setExpanded] = useState(() => panel === 'forms'
    ? fields === 0 : Boolean((panel && panel !== 'type-on-form') || selected));
  const change = (field: string, value: unknown) => {
    if (selected) update({ [field]: value } as AnnotationPatch);
    else annotation.tools.updateDefaults(activeTool, { [field]: value });
  };
  const title = labels[panel ?? selected?.subtype ?? activeTool] ?? 'Object';
  let content: ReactNode;
  if (panel === 'redact') {
    content = <>
      <p>Drag over content to mark it for permanent removal.</p>
      <p role="status">{pending} {pending === 1 ? 'area marked' : 'areas marked'}</p>
      <Button data-tone="danger" disabled={!pending || lock} onClick={confirm}>Apply redactions</Button>
      {selected?.subtype === 'redact' && <Button variant="outline" data-tone="danger" disabled={lock}
        onClick={() => run(() => annotation.selection.delete(), 'Could not remove the mark.')}>Remove selected mark</Button>}
    </>;
  } else if (panel === 'forms') {
    content = <>
      {fields > 0 ? <p>{fields} form {fields === 1 ? 'field' : 'fields'}. Select a field on the page to fill it.</p> :
        <Notice>{xfa ? "This form uses Adobe XFA, which browsers can't fill. Use 'Type on form' to add text instead." :
          'This PDF has no fillable fields. You can still type on it.'}</Notice>}
      <Button onClick={() => typeOnForm()}><Type aria-hidden /> Type on form</Button>
      <fieldset className={styles.formQuickActions}>
        <legend><OptionLabel tip={tips.formQuickActions} /></legend>
        <div>
          {([
            ['text', 'Add text', Type], ['check', 'Add checkmark', Check], ['dot', 'Add dot', Circle],
            ['cross', 'Add X', X], ['date', 'Date', CalendarDays],
          ] as const).map(([mark, label, Icon]) =>
            <Button key={mark} type="button" size="sm" variant="outline" onClick={() => typeOnForm(mark)}>
              <Icon aria-hidden /> {label}
            </Button>)}
        </div>
      </fieldset>
      {fields > 0 && <OptionCheckbox className="pdf-checkbox" tip={pdfOptionTips.export.flatten} checked={flatten} disabled={lock}
        onChange={event => setFlatten(event.target.checked)} />}
    </>;
  } else if (panel === 'type-on-form') {
    const entry = isFormText(selected) ? selected : undefined;
    const size = typing.draft ? typing.fontSize : entry?.fontSize;
    const override = typing.draft ? typing.draft.override : entry && formTextSize(entry);
    content = <>
      <OptionField tip={tips.formFont}>
        <Select value={typing.font} onValueChange={selection => typing.setFont(selection as FormTyping['font'])}>
          {textFonts.map(font => <SelectOption key={font} value={font}>{fontFaces[font].label}</SelectOption>)}
        </Select>
      </OptionField>
      {size !== undefined && <div className={styles.formOptions} data-form-text-properties>
        <Numeric tip={tips.formFontSize} value={size} min={7} max={72} change={next => typing.resizeFont(entry, next)} />
        <OptionCheckbox className="pdf-checkbox" tip={tips.formAutoFit} checked={override === undefined}
          onChange={event => typing.resizeFont(entry, event.target.checked ? undefined : size)} />
      </div>}
      {entry && !typing.draft && <Button type="button" variant="outline" data-tone="danger"
        onClick={() => typing.remove(entry)}><Trash2 aria-hidden /> Delete text box</Button>}
      <fieldset>
        <legend><OptionLabel tip={tips.formEntry} /></legend>
        <div className={styles.formOptions}>
          {([['text', 'Text'], ['check', 'Checkmark'], ['dot', 'Dot'], ['cross', 'X'], ['date', 'Date']] as const).map(([mark, label]) =>
            <Button key={mark} type="button" size="sm" variant="outline" aria-pressed={typing.mark === mark}
              onClick={() => typing.setMark(mark)}>{label}</Button>)}
        </div>
      </fieldset>
      <Button variant="outline" onClick={() => run(addText, 'Could not place an entry on this page.')}>Place on page {current + 1}</Button>
    </>;
  } else if (panel) {
    content = <InsertProperties key={panel} panel={panel} prepareImage={prepareImage} insert={insert} run={run} />;
  } else {
    const move = (axis: 'x' | 'y' | 'width' | 'height', value: number) => {
      if (selected) update({ rect: { ...selected.rect, [axis]: value } });
    };
    content = <>
      {!selected && activeTool === 'free-text' && <>
        <p>Click or tap a page to add text.</p>
        <Button variant="outline" onClick={() => run(addText, 'Could not add text to this page.')}>Add text on page {current + 1}</Button>
      </>}
      {style.properties.map(property => {
        const { key } = property;
        const value = style.values[key];
        if (property.control === 'color') return <Colors key={key} tip={key === 'interiorColor' ? tips.fill : key === 'fontColor' ? tips.textColor : tips.color}
          value={value} none={property.allowsNone} change={next => change(key, next)} />;
        if (property.control === 'number') {
          const opacity = key === 'opacity';
          const tip = opacity ? tips.opacity : key === 'strokeWidth' ? tips.stroke : tips.fontSize;
          return <Numeric key={key} tip={tip} value={typeof value === 'number' ? value * (opacity ? 100 : 1) : property.min}
            min={property.min * (opacity ? 100 : 1)} max={property.max * (opacity ? 100 : 1)} step={opacity ? 1 : property.step}
            change={next => change(key, opacity ? next / 100 : next)} />;
        }
        if (key === 'fontFamily') return <OptionField key={key} tip={tips.font}>
          <Select value={typeof value === 'string' && textFonts.some(font => font === value) ? value : ''}
            onValueChange={selection => change(key, selection)}>
            <SelectOption value="" disabled>Document font</SelectOption>
            {textFonts.map(font => <SelectOption key={font} value={font}>{fontFaces[font].label}</SelectOption>)}
          </Select></OptionField>;
        if (key === 'textAlign') return <OptionField key={key} tip={tips.alignment}>
          <Select value={String(value ?? 'left')} onValueChange={selection => change(key, selection)}>
            <SelectOption value="left">Left</SelectOption><SelectOption value="center">Center</SelectOption><SelectOption value="right">Right</SelectOption>
          </Select></OptionField>;
        if (key === 'bold') return <OptionCheckbox key={key} className="pdf-checkbox" tip={tips.bold}
          checked={value === true} onChange={event => change(key, event.target.checked)} />;
        return null;
      })}
      {selected && <>
        {annotation.isMovable(selected.ref) && <div className={styles.geometry}>
          <Numeric tip={tips.x} value={selected.rect.x} change={value => move('x', value)} />
          <Numeric tip={tips.y} value={selected.rect.y} change={value => move('y', value)} />
          <Numeric tip={tips.width} min={1} value={selected.rect.width} change={value => move('width', value)} />
          <Numeric tip={tips.height} min={1} value={selected.rect.height} change={value => move('height', value)} />
        </div>}
        <div className={styles.objectActions}>
          <IconButton label="Duplicate object" icon={Copy} disabled={!annotation.selection.canDuplicate()}
            onClick={() => run(() => annotation.selection.duplicate(), 'Could not duplicate the selected object.')} />
          <IconButton label="Bring to front" icon={Layers}
            onClick={() => run(() => annotation.reorder([selected.ref], 'end'), 'Could not move the selected object forward.')} />
          <IconButton label="Send to back" icon={Layers}
            onClick={() => run(() => annotation.reorder([selected.ref], 'start'), 'Could not move the selected object back.')} />
          <IconButton label="Delete object" icon={Trash2} data-tone="danger" disabled={!annotation.canDelete(selected.ref)}
            onClick={() => run(() => annotation.selection.delete(), 'Could not delete the selected object.')} />
        </div>
      </>}
    </>;
  }
  return <aside className={styles.properties} aria-label="Object and tool properties" data-expanded={expanded}>
    <div className={styles.propertiesHeader}>
      <h2>{title}</h2>
      <IconButton label={expanded ? 'Collapse properties' : 'Expand properties'} icon={Settings2}
        className={styles.expandProperties} aria-expanded={expanded} onClick={() => setExpanded(!expanded)} />
      <IconButton label="Close properties" icon={X} onClick={close} />
    </div>
    <ScrollArea className={styles.propertiesScroll}>
      <fieldset disabled={lock} className={styles.propertiesContent}>{content}</fieldset>
    </ScrollArea>
  </aside>;
}
