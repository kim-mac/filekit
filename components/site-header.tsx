'use client';

import Link from 'next/link';
import { AudioLines, ChevronDown, FileText, Image, Layers, ShieldCheck, Video } from 'lucide-react';
import { DropdownMenu, Popover } from 'radix-ui';
import { categories } from '../lib/core/categories';
import type { Category } from '../lib/core/contracts';
import { Button } from './ui/button';

const categoryIcons = { image: Image, pdf: FileText, audio: AudioLines, video: Video } satisfies Record<Category, typeof Image>;

function CategoryIcon({ id }: { id: Category }) {
  const Icon = categoryIcons[id];
  return <Icon size={17} aria-hidden />;
}

function CategorySwitcher({ current, accent }: { current: Category; accent?: 'green' }) {
  const currentName = categories.find(({ id }) => id === current)?.name;

  return (
    <nav aria-label="Tool categories">
      <div className="category-segments">
        {categories.map(({ id, name, href }) => href ? (
          <Link key={id} href={href} prefetch={false} aria-current={id === current ? 'page' : undefined}><CategoryIcon id={id} />{name}</Link>
        ) : (
          <button key={id} type="button" disabled><CategoryIcon id={id} />{name}<span className="category-soon">Soon</span></button>
        ))}
      </div>
      <div className="category-dropdown">
        <DropdownMenu.Root modal={false}>
          <DropdownMenu.Trigger asChild>
            <Button variant="outline" aria-label={`Switch category, current: ${currentName}`}>
              <CategoryIcon id={current} />{currentName} <ChevronDown aria-hidden />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="category-menu" data-accent={accent} align="start" sideOffset={8}>
              {categories.map(({ id, name, href }) => href ? (
                <DropdownMenu.Item key={id} asChild>
                  <Link href={href} prefetch={false} aria-current={id === current ? 'page' : undefined}><CategoryIcon id={id} />{name}</Link>
                </DropdownMenu.Item>
              ) : (
                <DropdownMenu.Item key={id} disabled><CategoryIcon id={id} />{name}<span className="category-soon">Soon</span></DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </nav>
  );
}

export function SiteHeader({ current, accent = current ? 'green' : undefined }: { current?: Category; accent?: 'green' }) {
  return (
    <header className="site-header page-container" data-accent={accent}>
      <div className="site-brand">
        <Link href="/" prefetch={false} className="wordmark" aria-label="FileKit home" aria-current={current ? undefined : 'page'}>
          <Layers size={20} aria-hidden /> FileKit
        </Link>
        {current && <CategorySwitcher current={current} accent={accent} />}
      </div>
      <span className="privacy privacy-long"><ShieldCheck size={16} aria-hidden /> Files stay on this device</span>
      <div className="privacy-compact">
        <Popover.Root>
          <Popover.Trigger asChild>
            <Button className="privacy" variant="secondary" size="icon" aria-label="Files stay on this device" title="Files stay on this device">
              <ShieldCheck aria-hidden />
            </Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content align="end" sideOffset={8} aria-label="File privacy"
              className="z-50 rounded-md bg-foreground px-3 py-1.5 text-xs text-background">
              Files stay on this device
              <Popover.Arrow className="fill-foreground" />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </header>
  );
}
