import {
  ArrowUpRight, Ban, Check, ChevronDown, Circle, Ellipsis, Hand, Highlighter, ImagePlus, Minus, MousePointer2,
  PenLine, Search, Signature, Square, Stamp, Strikethrough, TextCursorInput, Type, Underline, X,
  type LucideIcon,
} from 'lucide-react';
import { ScrollArea } from '../../ui/scroll-area';
import { DropdownMenu } from 'radix-ui';
import { useState, useSyncExternalStore, type ComponentProps } from 'react';
import { Button } from '../../ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip';
import styles from './embed-editor.module.css';

export type InsertTool = 'image' | 'signature' | 'check' | 'cross' | 'date';
export type EditorPanel = InsertTool | 'forms' | 'type-on-form' | 'redact';
type Panel = EditorPanel;

export function IconButton({ label, icon: Icon, showLabel, className = '', ...props }: ComponentProps<typeof Button> & {
  label: string; icon: LucideIcon; showLabel?: boolean;
}) {
  return <Tooltip>
    <TooltipTrigger asChild>
      <Button type="button" variant="ghost" size="sm" aria-label={label}
        className={`${styles.iconButton} ${className}`} {...props}>
        <Icon aria-hidden />{showLabel && <span>{label}</span>}
      </Button>
    </TooltipTrigger>
    <TooltipContent sideOffset={5}>{label}</TooltipContent>
  </Tooltip>;
}

interface Choice { id: string; label: string; icon: LucideIcon; panel?: Panel }
const navigation: Choice[] = [
  { id: 'pointer', label: 'Select', icon: MousePointer2 }, { id: 'pan', label: 'Pan', icon: Hand },
];
const annotate: Choice[] = [
  { id: 'highlight', label: 'Highlight', icon: Highlighter }, { id: 'underline', label: 'Underline', icon: Underline },
  { id: 'strikeout', label: 'Strikethrough', icon: Strikethrough }, { id: 'ink', label: 'Freehand draw', icon: PenLine },
];
const shapes: Choice[] = [
  { id: 'square', label: 'Rectangle', icon: Square }, { id: 'circle', label: 'Ellipse', icon: Circle },
  { id: 'line', label: 'Line', icon: Minus }, { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
];
const inserts: Choice[] = [
  { id: 'pointer', panel: 'image', label: 'Image', icon: ImagePlus }, { id: 'pointer', panel: 'signature', label: 'Signature', icon: Signature },
  { id: 'pointer', panel: 'check', label: 'Checkmark stamp', icon: Check }, { id: 'pointer', panel: 'cross', label: 'X stamp', icon: X },
  { id: 'pointer', panel: 'date', label: 'Date stamp', icon: Stamp },
];
export const compactQuery = '(max-width: 839px), (pointer: coarse)';
function subscribeToCompactView(update: () => void) {
  const query = window.matchMedia(compactQuery);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}

function ToolGroup({ label, choices, defaultOpen, tool, panel, disabled, activate }: {
  label: string; choices: Choice[]; defaultOpen?: boolean; tool: string; panel?: Panel; disabled: boolean;
  activate: (id: string, panel?: Panel) => void;
}) {
  const [last, setLast] = useState(choices[0]);
  const selected = choices.find(choice => choice.panel ? choice.panel === panel : choice.id === tool && !panel);
  return <div className={styles.toolGroup} data-active={Boolean(selected)}>
    <IconButton label={label} showLabel icon={last.icon} className={styles.groupPrimary} aria-description={`${last.label}, last used`}
      disabled={disabled} aria-pressed={Boolean(selected)} onClick={() => activate(last.id, last.panel)} />
    <DropdownMenu.Root defaultOpen={defaultOpen}>
      <DropdownMenu.Trigger asChild>
        <Button type="button" variant="ghost" size="sm" className={styles.toolMenu} aria-label={`${label} tools`} disabled={disabled}>
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} data-accent="green" sideOffset={6} align="start" collisionPadding={8}>
          <ScrollArea className="menu-scroll-area">
            {choices.map(choice => <DropdownMenu.Item key={choice.label} className={styles.menuItem}
              onSelect={() => { setLast(choice); activate(choice.id, choice.panel); }}>
              <choice.icon size={16} aria-hidden /><span>{choice.label}</span>
              {selected === choice && <Check size={14} aria-hidden />}
            </DropdownMenu.Item>)}
          </ScrollArea>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>;
}

export function EditorToolBar({ tool, panel, openAnnotate, disabled, find, activate, search, compactViewActions }: {
  tool: string; panel?: Panel; openAnnotate?: boolean; disabled: boolean; find: boolean;
  activate: (id: string, panel?: Panel) => void;
  search: () => void;
  compactViewActions: readonly { label: string; icon: LucideIcon; disabled?: boolean; run: () => void }[];
}) {
  const shared = { tool, panel, disabled, activate };
  const compact = useSyncExternalStore(subscribeToCompactView, () => window.matchMedia(compactQuery).matches, () => false);
  return <div className={styles.tools} role="group" aria-label="PDF editing tools">
    <div className={styles.desktopPointer}>
      <IconButton label="Pan" showLabel icon={Hand} aria-keyshortcuts="H" disabled={disabled}
        aria-pressed={tool === 'pan'} onClick={() => activate('pan')} />
      <IconButton label="Select" showLabel icon={MousePointer2} aria-keyshortcuts="V" disabled={disabled}
        aria-pressed={tool === 'pointer' && !panel} onClick={() => activate('pointer')} />
    </div>
    <span className={styles.divider} />
    <IconButton label="Text" showLabel icon={Type} aria-keyshortcuts="T" disabled={disabled}
      aria-pressed={tool === 'free-text'} onClick={() => activate('free-text')} />
    <ToolGroup label="Annotate" defaultOpen={openAnnotate} choices={annotate} {...shared} />
    <ToolGroup label="Shapes" choices={shapes} {...shared} />
    <ToolGroup label="Insert" choices={inserts} {...shared} />
    <IconButton label="Redact" showLabel icon={Ban} disabled={disabled} className={styles.overflowTool}
      aria-pressed={tool === 'redact' || panel === 'redact'} onClick={() => activate('redact', 'redact')} />
    <IconButton label="Forms" showLabel icon={TextCursorInput} disabled={disabled}
      aria-pressed={panel === 'forms' || panel === 'type-on-form'} onClick={() => activate('pointer', 'forms')} />
    <IconButton label="Search" showLabel icon={Search} aria-keyshortcuts="Control+F Meta+F" disabled={disabled} className={styles.overflowTool}
      aria-expanded={find} onClick={search} />
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button type="button" size="sm" variant="ghost" aria-label="More" title="More editing tools"
          className={`${styles.iconButton} ${styles.moreTools}`} disabled={disabled} data-active={tool === 'redact' || find}
          data-compact-active={!find && panel !== 'forms' && panel !== 'type-on-form' && (Boolean(panel) || !['pointer', 'free-text'].includes(tool))}>
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} data-accent="green" sideOffset={6} align="end" collisionPadding={8}>
          <ScrollArea className="menu-scroll-area">
            {compact && <DropdownMenu.Group className={styles.compactMenuGroup}>
              <DropdownMenu.Label className={styles.menuLabel}>Page view</DropdownMenu.Label>
              {compactViewActions.map(({ label, icon: Icon, disabled, run }) =>
                <DropdownMenu.Item key={label} className={styles.menuItem} disabled={disabled} onSelect={run}>
                  <Icon size={16} aria-hidden /> {label}
                </DropdownMenu.Item>)}
            </DropdownMenu.Group>}
            {compact && ([
              ['Navigation', navigation], ['Annotate', annotate], ['Shapes', shapes], ['Insert', inserts],
            ] as const).map(([label, values]) => <DropdownMenu.Group key={label} className={styles.compactMenuGroup}>
              <DropdownMenu.Label className={styles.menuLabel}>{label}</DropdownMenu.Label>
              {values.map(choice => <DropdownMenu.Item key={choice.label} className={styles.menuItem}
                onSelect={() => activate(choice.id, choice.panel)}>
                <choice.icon size={16} aria-hidden /> {choice.label}
                {(choice.panel ? panel === choice.panel : !panel && tool === choice.id) && <Check size={14} aria-hidden />}
              </DropdownMenu.Item>)}
            </DropdownMenu.Group>)}
            <DropdownMenu.Item className={styles.menuItem} onSelect={() => activate('redact', 'redact')}>
              <Ban size={16} aria-hidden /> Redact
            </DropdownMenu.Item>
            <DropdownMenu.Item className={styles.menuItem} onSelect={() => requestAnimationFrame(search)}>
              <Search size={16} aria-hidden /> Search
            </DropdownMenu.Item>
          </ScrollArea>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>;
}
