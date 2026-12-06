'use client';

import { Search, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SearchEntry } from '../lib/launch/workspace-launch';
import { getTheme, setTheme } from '../lib/theme-preference';
import { useFileIntake } from './file-intake';
import { ControlHint } from './ui/control-hint';

const recentKey = 'filekit-recent-tools';

function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
    return Array.isArray(value) ? value.filter((href): href is string => typeof href === 'string').slice(0, 8) : [];
  } catch { return []; }
}

function score(query: string, entry: SearchEntry) {
  const title = entry.title.toLowerCase();
  const text = title + ' ' + entry.keywords.toLowerCase();
  return query.split(/\s+/).reduce((total, term) => {
    if (title.startsWith(term)) return total + 12;
    if (title.includes(term)) return total + 8;
    if (text.includes(term)) return total + 5;
    let index = 0;
    for (const char of term) {
      index = text.indexOf(char, index) + 1;
      if (index === 0) return -Infinity;
    }
    return total + 1;
  }, 0);
}

export function SearchButton() {
  return <ControlHint text="Search (Ctrl/⌘ K)" side="bottom">
    <Dialog.Trigger className="site-action site-search" aria-label="Search FileKit" aria-keyshortcuts="Control+K Meta+K">
      <Search size={17} aria-hidden />
    </Dialog.Trigger>
  </ControlHint>;
}

export function CommandPalette({ entries, children }: { entries: SearchEntry[]; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const intake = useFileIntake();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const previousFocus = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);

  function changeOpen(value: boolean) {
    if (value) {
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery('');
      setSelected(0);
      setRecent(readRecent());
    }
    setOpen(value);
  }

  useEffect(() => {
    if (!pathname?.startsWith('/tools/') || pathname === '/tools/') return;
    try {
      localStorage.setItem(recentKey, JSON.stringify([pathname, ...readRecent().filter(href => href !== pathname)].slice(0, 8)));
    } catch {
      // Search still works when browser storage is unavailable.
    }
  }, [pathname]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      if (!event.repeat) changeOpen(!open);
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [open]);

  const actions = [
    { title: 'Open file', href: 'open', keywords: 'upload select drop paste' },
    { title: 'Toggle theme', href: 'theme', keywords: 'light dark appearance' },
  ];
  const defaults = [...recent.flatMap(href => entries.filter(entry => entry.href === href)), ...actions, ...entries];
  const needle = query.trim().toLowerCase();
  const results = (needle ? [...actions, ...entries].map(entry => ({ entry, score: score(needle, entry) }))
    .filter(match => Number.isFinite(match.score)).sort((a, b) => b.score - a.score)
    .map(({ entry }) => entry) : [...new Map(defaults.map(entry => [entry.href, entry])).values()]).slice(0, 12);
  const current = results[selected];

  useEffect(() => {
    if (open) document.getElementById('filekit-search-' + selected)?.scrollIntoView({ block: 'nearest' });
  }, [open, selected]);

  function execute(entry: SearchEntry) {
    setOpen(false);
    if (entry.href === 'open') {
      intake?.openPicker();
    } else if (entry.href === 'theme') {
      const dark = getTheme() === 'dark' || (getTheme() === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      setTheme(dark ? 'light' : 'dark');
    } else {
      router.push(entry.href);
    }
  }

  return <Dialog.Root open={open} onOpenChange={changeOpen}>
    {children}
    <Dialog.Portal>
      <Dialog.Overlay className="palette-overlay" />
      <Dialog.Content className="command-palette" onOpenAutoFocus={event => {
        event.preventDefault();
        input.current?.focus();
      }} onCloseAutoFocus={event => {
        if (!previousFocus.current?.isConnected) return;
        event.preventDefault();
        previousFocus.current.focus();
      }}>
        <Dialog.Title>Search FileKit</Dialog.Title>
        <Dialog.Description className="sr-only">Find a category, tool, or action. Use the arrow keys to move and Enter to select.</Dialog.Description>
        <Dialog.Close className="site-action palette-close" aria-label="Close search"><X size={18} aria-hidden /></Dialog.Close>
        <input ref={input} className="palette-input" role="combobox" aria-label="Search categories, tools, and actions"
          aria-expanded="true" aria-controls="filekit-search-results" aria-autocomplete="list"
          aria-activedescendant={current ? 'filekit-search-' + selected : undefined}
          type="text" placeholder="Search categories, tools, and actions" value={query}
          onChange={event => { setQuery(event.currentTarget.value); setSelected(0); }}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (results.length) setSelected(index => (index + results.length + (event.key === 'ArrowDown' ? 1 : -1)) % results.length);
            }
            if (event.key === 'Enter' && current) { event.preventDefault(); execute(current); }
          }} />
        <ul className="palette-results" id="filekit-search-results" role="listbox" aria-label="Search results">
          {results.map((entry, index) => <li key={entry.href} id={'filekit-search-' + index} role="option"
            aria-selected={selected === index} onMouseDown={event => event.preventDefault()} onClick={() => execute(entry)}>
            {entry.title}
          </li>)}
        </ul>
        {!results.length && <p className="palette-empty" role="status">No matching tools or actions.</p>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
