import { PanelLeft, PanelRight, Settings2, X } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode, type Ref } from 'react';
import type { Category } from '../../lib/core/contracts';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ScrollArea } from '../ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import './workspace-sidebars.css';

const expandedQuery = '(width >= 1280px)';

function subscribeToWideLayout(change: () => void) {
  const media = window.matchMedia(expandedQuery);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

function useSidebarPreferences(category: Category) {
  const storageKey = `filekit:${category}:sidebars`;
  const [preferences, setPreferences] = useState<{ left?: boolean; right?: boolean }>({});

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
      setPreferences({
        left: typeof saved?.left === 'boolean' ? saved.left : undefined,
        right: typeof saved?.right === 'boolean' ? saved.right : undefined,
      });
    } catch { /* Layout controls remain available when storage is blocked. */ }
  }, [storageKey]);

  const change = useCallback((side: 'left' | 'right', value: boolean) => {
    const next = { ...preferences, [side]: value };
    setPreferences(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep the in-memory preference. */ }
  }, [preferences, storageKey]);
  return { preferences, change };
}

function useSidebarShortcuts(enabled: boolean, toggleLeft: () => void, toggleRight?: (event: KeyboardEvent) => void) {
  useEffect(() => {
    if (!enabled) return;
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
        event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role=dialog], [role=menu], [role=combobox], [role=listbox]')) return;
      if (event.key === '[') toggleLeft();
      else if (event.key === ']' && toggleRight) toggleRight(event);
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [enabled, toggleLeft, toggleRight]);
}

export function useWorkspaceToolList(category: Category, enabled: boolean) {
  const { preferences, change } = useSidebarPreferences(category);
  const collapsed = preferences.left ?? false;
  const toggle = useCallback(() => change('left', !collapsed), [change, collapsed]);
  useSidebarShortcuts(enabled, toggle);
  return { collapsed, toggle };
}

export function useWorkspaceSidebars(category: 'pdf' | 'video', theater = false, shortcutsDisabled = false) {
  const { preferences, change } = useSidebarPreferences(category);
  const [toolList, setToolList] = useState<HTMLDivElement | null>(null);
  const optionsToggle = useRef<HTMLButtonElement>(null);
  const wide = useSyncExternalStore(subscribeToWideLayout, () => window.matchMedia(expandedQuery).matches, () => true);
  const leftCollapsed = preferences.left ?? !wide;
  const rightCollapsed = preferences.right ?? false;
  const optionsId = useId();
  const toggleLeft = useCallback(() => change('left', !leftCollapsed), [change, leftCollapsed]);
  const toggleRight = useCallback(() => change('right', !rightCollapsed), [change, rightCollapsed]);
  const toggleRightFromShortcut = useCallback((event: KeyboardEvent) => {
    if (!rightCollapsed && event.target instanceof Node && optionsToggle.current?.parentElement?.contains(event.target)) {
      optionsToggle.current.focus({ preventScroll: true });
    }
    toggleRight();
  }, [rightCollapsed, toggleRight]);
  useSidebarShortcuts(!theater && !shortcutsDisabled, toggleLeft, toggleRightFromShortcut);

  return {
    layout: { leftCollapsed, rightCollapsed, theater },
    toolList, setToolList, optionsId, optionsToggle, leftCollapsed, rightCollapsed,
    toggleLeft, toggleRight,
    openOptions: () => { if (rightCollapsed) change('right', false); },
  };
}

type Sidebars = ReturnType<typeof useWorkspaceSidebars>;

function SidebarButton({ label, shortcut, expanded, controls, onClick, buttonRef, children }: {
  label: string;
  shortcut: '[' | ']';
  expanded: boolean;
  controls: string;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return <Tooltip>
    <TooltipTrigger asChild>
      <Button ref={buttonRef} className="workspace-sidebar-toggle" size="icon" variant="ghost" type="button"
        aria-label={label} aria-keyshortcuts={shortcut} aria-expanded={expanded} aria-controls={controls} onClick={onClick}>
        {children}
      </Button>
    </TooltipTrigger>
    <TooltipContent>{label} ({shortcut})</TooltipContent>
  </Tooltip>;
}

export function WorkspaceToolListToggle({ title, collapsed, controls, onClick }: {
  title: string;
  collapsed: boolean;
  controls: string;
  onClick: () => void;
}) {
  return <SidebarButton label={`${collapsed ? 'Expand' : 'Collapse'} ${title}`} shortcut="["
    expanded={!collapsed} controls={controls} onClick={onClick}><PanelLeft aria-hidden /></SidebarButton>;
}

export function WorkspaceToolSidebar({ title, sidebars }: { title: string; sidebars: Sidebars }) {
  const titleId = useId();
  const listId = useId();
  const { leftCollapsed, toggleLeft, setToolList } = sidebars;
  return <Card className="workspace-card workspace-tool-sidebar" role="region" aria-labelledby={titleId}>
    <div className="panel-heading">
      <h2 id={titleId}>{title}</h2>
      <WorkspaceToolListToggle title={title} collapsed={leftCollapsed} controls={listId} onClick={toggleLeft} />
    </div>
    <ScrollArea className="workspace-tool-list" direction="both" id={listId}>
      <div ref={setToolList} />
    </ScrollArea>
  </Card>;
}

export function WorkspaceOptionsSidebar({ sidebars, icon: Icon, children, exportCard }: {
  sidebars: Sidebars;
  icon: ComponentType<{ 'aria-hidden'?: boolean }>;
  children: ReactNode;
  exportCard?: ReactNode;
}) {
  const { optionsId, optionsToggle, rightCollapsed, toggleRight } = sidebars;
  const [sheet, setSheet] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const aside = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (rightCollapsed && sheet) {
      setSheet(false);
      trigger.current?.focus({ preventScroll: true });
    }
  }, [rightCollapsed, sheet]);

  useEffect(() => {
    if (!sheet) return;
    close.current?.focus({ preventScroll: true });
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Element &&
        !aside.current?.contains(event.target) && !trigger.current?.contains(event.target) &&
        !event.target.closest('[data-option-tip-open], [data-slot="tooltip-content"], .select-menu')) setSheet(false);
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [sheet]);

  function closeSheet() {
    setSheet(false);
    trigger.current?.focus();
  }

  const options = <aside ref={aside} className="workspace-card workspace-context"
    aria-label={exportCard ? 'Tool options' : 'Editing and export'} data-sheet-open={sheet}
    onBlur={event => {
      if (sheet && event.relatedTarget instanceof HTMLElement && !event.currentTarget.contains(event.relatedTarget) &&
          !event.relatedTarget.closest('.select-menu')) setSheet(false);
    }}
    onKeyDown={event => { if (sheet && event.key === 'Escape' && !event.defaultPrevented) closeSheet(); }}>
    <SidebarButton label={rightCollapsed ? 'Expand tool options' : 'Collapse tool options'} shortcut="]"
      expanded={!rightCollapsed} controls={optionsId} onClick={toggleRight} buttonRef={optionsToggle}>
      {rightCollapsed ? <Icon aria-hidden /> : <PanelRight aria-hidden />}
    </SidebarButton>
    {sheet && <Button ref={close} className="workspace-sheet-close" size="icon" variant="outline"
      aria-label="Close tool options" title="Close tool options" onClick={closeSheet}><X aria-hidden /></Button>}
    <ScrollArea className="workspace-context-content" id={optionsId}>{children}</ScrollArea>
  </aside>;

  return <>
    <div className="workspace-sheet-trigger">
      <Button ref={trigger} type="button" variant="outline" aria-controls={optionsId}
        aria-expanded={sheet} onClick={() => { sidebars.openOptions(); setSheet(true); }}><Settings2 aria-hidden /> Tool options</Button>
    </div>
    {exportCard ? <div className="workspace-right-column">{options}{exportCard}</div> : options}
  </>;
}
