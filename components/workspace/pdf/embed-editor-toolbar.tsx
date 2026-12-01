import {
  ArrowUpRight, Ban, Check, ChevronDown, Circle, Hand, Highlighter, ImagePlus, Minus, MousePointer2,
  PenLine, Search, Signature, Square, Stamp, Strikethrough, TextCursorInput, Type, Underline, X,
  type LucideIcon,
} from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useState, type ComponentProps } from 'react';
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

function ToolGroup({ label, choices, tool, panel, disabled, activate, className = '' }: {
  label: string; choices: Choice[]; tool: string; panel?: Panel; disabled: boolean;
  activate: (id: string, panel?: Panel) => void; className?: string;
}) {
  const [last, setLast] = useState(choices[0]);
  const selected = choices.find(choice => choice.panel ? choice.panel === panel : choice.id === tool && !panel);
  const MobileIcon = selected?.icon ?? last.icon;
  return <div className={`${styles.toolGroup} ${className}`} data-active={Boolean(selected)}>
    <IconButton label={label} showLabel icon={last.icon} className={styles.groupPrimary} aria-description={`${last.label}, last used`}
      disabled={disabled} aria-pressed={Boolean(selected)} onClick={() => activate(last.id, last.panel)} />
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button type="button" variant="ghost" size="sm" className={styles.toolMenu} aria-label={`${label} tools`} disabled={disabled}>
          <ChevronDown className={styles.menuChevron} aria-hidden />
          <MobileIcon className={styles.menuToolIcon} aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.menu} sideOffset={6} align="start" collisionPadding={8}>
          {choices.map(choice => <DropdownMenu.Item key={choice.label} className={styles.menuItem}
            onSelect={() => { setLast(choice); activate(choice.id, choice.panel); }}>
            <choice.icon size={16} aria-hidden /><span>{choice.label}</span>
            {selected === choice && <Check size={14} aria-hidden />}
          </DropdownMenu.Item>)}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </div>;
}

export function EditorToolBar({ tool, panel, disabled, find, activate, search }: {
  tool: string; panel?: Panel; disabled: boolean; find: boolean;
  activate: (id: string, panel?: Panel) => void;
  search: () => void;
}) {
  const shared = { tool, panel, disabled, activate };
  return <div className={styles.tools} role="group" aria-label="PDF editing tools">
    <div className={styles.desktopPointer}>
      <IconButton label="Select" showLabel icon={MousePointer2} aria-keyshortcuts="V" disabled={disabled}
        aria-pressed={tool === 'pointer' && !panel} onClick={() => activate('pointer')} />
      <IconButton label="Pan" showLabel icon={Hand} aria-keyshortcuts="H" disabled={disabled}
        aria-pressed={tool === 'pan'} onClick={() => activate('pan')} />
    </div>
    <ToolGroup label="Select / Pan" choices={navigation} className={styles.mobilePointer} {...shared} />
    <span className={styles.divider} />
    <IconButton label="Text" showLabel icon={Type} aria-keyshortcuts="T" disabled={disabled}
      aria-pressed={tool === 'free-text'} onClick={() => activate('free-text')} />
    <ToolGroup label="Annotate" choices={annotate} {...shared} />
    <ToolGroup label="Shapes" choices={shapes} {...shared} />
    <ToolGroup label="Insert" choices={inserts} {...shared} />
    <IconButton label="Redact" showLabel icon={Ban} disabled={disabled}
      aria-pressed={tool === 'redact' || panel === 'redact'} onClick={() => activate('redact', 'redact')} />
    <IconButton label="Forms" showLabel icon={TextCursorInput} disabled={disabled}
      aria-pressed={panel === 'forms' || panel === 'type-on-form'} onClick={() => activate('pointer', 'forms')} />
    <IconButton label="Search" showLabel icon={Search} aria-keyshortcuts="Control+F Meta+F" disabled={disabled}
      aria-expanded={find} onClick={search} />
  </div>;
}
