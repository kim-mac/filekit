'use client';

import Link from 'next/link';
import { AudioLines, ChevronDown, FileText, Image, Layers, Video } from 'lucide-react';
import { useEffect } from 'react';
import { DropdownMenu } from 'radix-ui';
import { categories } from '../lib/core/categories';
import type { Category } from '../lib/core/contracts';
import { preloadCategoryEngine } from '../lib/workers/preload-category-engine';
import { PrivacyStatus } from './pwa/privacy-status';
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
        {categories.map(({ id, name, href }) => (
          <Link key={id} href={href} prefetch={false} aria-current={id === current ? 'page' : undefined}><CategoryIcon id={id} />{name}</Link>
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
              {categories.map(({ id, name, href }) => (
                <DropdownMenu.Item key={id} asChild>
                  <Link href={href} prefetch={false} aria-current={id === current ? 'page' : undefined}><CategoryIcon id={id} />{name}</Link>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </nav>
  );
}

export function SiteHeader({ current, accent = current ? 'green' : undefined }: { current?: Category; accent?: 'green' }) {
  useEffect(() => { if (current) preloadCategoryEngine(current); }, [current]);

  return (
    <header className="site-header page-container" data-accent={accent}>
      <div className="site-brand">
        <Link href="/" prefetch={false} className="wordmark" aria-label="FileKit home" aria-current={current ? undefined : 'page'}>
          <Layers size={20} aria-hidden /> FileKit
        </Link>
        {current && <CategorySwitcher current={current} accent={accent} />}
      </div>
      <PrivacyStatus accent={accent} />
    </header>
  );
}
