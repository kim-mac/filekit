'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { categories } from '../lib/core/categories';
import type { Category } from '../lib/core/contracts';
import { groupFiles } from '../lib/launch/formats';
import { Notice } from './ui/notice';

interface IntakeFiles { files: File[]; tool?: string }

const Intake = createContext<{
  openPicker: () => void;
  routeFiles: (files: File[], tool?: string) => void;
  takeFiles: (category: Category) => IntakeFiles | undefined;
  notice: ReactNode;
} | null>(null);

export function FileIntake({ children }: { children: ReactNode }) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const pending = useRef(new Map<Category, IntakeFiles>());
  const [summary, setSummary] = useState<{ others: Category[]; unsupported: string[] }>();
  const [announcement, setAnnouncement] = useState('');

  function go(category: Category) {
    const destination = categories.find(({ id }) => id === category)!;
    router.push(destination.href);
  }

  function routeFiles(files: File[], tool?: string) {
    if (!files.length) return;
    const { groups, unsupported, first } = groupFiles(files);
    pending.current = new Map([...groups].map(([category, files]) =>
      [category, { files, tool: category === first ? tool : undefined }]));
    setSummary({ others: [...groups.keys()].filter(category => category !== first), unsupported });
    if (first) {
      const category = categories.find(({ id }) => id === first)!;
      const count = groups.get(first)!.length;
      setAnnouncement(`Opening ${count} ${count === 1 ? 'file' : 'files'} in ${category.name}.`);
      go(first);
    } else setAnnouncement('');
  }

  function takeFiles(category: Category) {
    const files = pending.current.get(category);
    if (!files || summary?.others.includes(category)) return undefined;
    pending.current.delete(category);
    return files;
  }

  function dismiss() {
    for (const category of summary?.others ?? []) pending.current.delete(category);
    setSummary(undefined);
  }

  const notice = summary && (summary.others.length > 0 || summary.unsupported.length > 0) && (
    <div className="page-container intake-notice">
      {summary.unsupported.length > 0 && <Notice variant="error" onDismiss={() => setSummary({ ...summary, unsupported: [] })}>
        <p>FileKit can open supported images, PDFs, audio, and video. These files couldn’t be opened:</p>
        <ul>{summary.unsupported.map((name, index) => <li key={index}>{name}</li>)}</ul>
      </Notice>}
      {summary.others.length > 0 && <Notice onDismiss={dismiss}>
        <p>Open the remaining files in their workspaces.</p>
        <ul>{summary.others.map(category => {
          const files = pending.current.get(category)?.files ?? [];
          const name = categories.find(({ id }) => id === category)!.name;
          return <li key={category}>
            <Link href={categories.find(({ id }) => id === category)!.href} prefetch={false} onNavigate={() => {
              setSummary({ ...summary, others: summary.others.filter(id => id !== category) });
            }}>Open in {name}</Link>
            <span>{files.map(file => file.name).join(', ')}</span>
          </li>;
        })}</ul>
      </Notice>}
    </div>
  );

  return <Intake.Provider value={{ openPicker: () => picker.current?.click(), routeFiles, takeFiles, notice }}>
    <p className="sr-only" role="status">{announcement}</p>
    <input ref={picker} type="file" multiple hidden aria-label="Choose files" onChange={event => {
      routeFiles(Array.from(event.currentTarget.files ?? []));
      event.currentTarget.value = '';
    }} />
    {children}
  </Intake.Provider>;
}

export function useFileIntake() {
  return useContext(Intake);
}

export function clipboardFiles(clipboard: DataTransfer | null) {
  const files = Array.from(clipboard?.files ?? []);
  if (files.length) return files;
  return Array.from(clipboard?.items ?? []).flatMap(item => {
    const file = item.kind === 'file' ? item.getAsFile() : null;
    return file ? [file] : [];
  });
}

export function useIntakeFiles(category: Category, locked: boolean, onFiles: (files: File[], tool?: string) => void) {
  const intake = useFileIntake();
  const pathname = usePathname();
  useEffect(() => {
    if (locked || !categories.some(item => item.id === category && item.href === pathname)) return;
    const handoff = intake?.takeFiles(category);
    if (!handoff?.files.length) return;
    onFiles(handoff.files, handoff.tool);
    // Keep the loading navigation on the precached workspace route. Record
    // the selected tool once the in-memory files are safely in the workspace.
    if (handoff.tool) {
      const url = new URL(window.location.href);
      url.searchParams.set('tool', handoff.tool);
      window.history.replaceState(null, '', url);
    }
  }, [category, locked, onFiles, intake, pathname]);
}
