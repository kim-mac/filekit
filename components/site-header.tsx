'use client';

import { SearchButton } from './command-palette';
import { useFileIntake } from './file-intake';
import { ScrollArea } from './ui/scroll-area';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AudioLines, ChevronDown, FileText, Image, PanelsTopLeft, Table2, Video } from 'lucide-react';
import { useEffect } from 'react';
import { DropdownMenu } from 'radix-ui';
import { workspaceCategories as categories } from '../lib/core/categories';
import type { Category } from '../lib/core/contracts';
import { GITHUB_URL } from '../lib/site-config';
import { preloadCategoryEngine } from '../lib/workers/preload-category-engine';
import { PrivacyStatus } from './pwa/privacy-status';
import { ThemeMenu } from './theme-menu';
import { Button } from './ui/button';
import { ControlHint } from './ui/control-hint';
import { TooltipProvider } from './ui/tooltip';

const categoryIcons = { image: Image, pdf: FileText, audio: AudioLines, video: Video, social: PanelsTopLeft, data: Table2 } satisfies Record<Category, typeof Image>;

function CategoryIcon({ id }: { id: Category }) {
  const Icon = categoryIcons[id];
  return <Icon size={17} aria-hidden />;
}

function CategorySwitcher({ current }: { current: Category }) {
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
              <CategoryIcon id={current} /><span>{currentName}</span><ChevronDown aria-hidden />
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="category-menu" align="start" sideOffset={8}>
              <ScrollArea className="menu-scroll-area">
                {categories.map(({ id, name, href }) => (
                  <DropdownMenu.Item key={id} asChild>
                    <Link href={href} prefetch={false} aria-current={id === current ? 'page' : undefined}><CategoryIcon id={id} />{name}</Link>
                  </DropdownMenu.Item>
                ))}
              </ScrollArea>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    </nav>
  );
}

function GitHubLink() {
  return <ControlHint text="GitHub" side="bottom">
    <a className="site-action site-github" href={GITHUB_URL} aria-label="GitHub" target="_blank" rel="noopener noreferrer">
      <svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true">
        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
      </svg>
      <span className="site-github-label">GitHub</span>
    </a>
  </ControlHint>;
}

export function SiteHeader({ current }: { current?: Category }) {
  const pathname = usePathname();
  const intake = useFileIntake();
  useEffect(() => { if (current) preloadCategoryEngine(current === 'social' ? 'image' : current); }, [current]);

  return (
    <>
    <header className="site-header page-container" data-accent={current ? 'green' : undefined}>
      <div className="site-brand">
        <Link href="/" prefetch={false} className="wordmark" aria-label="FileKit home" aria-current={pathname === '/' ? 'page' : undefined}>
          <img className="wordmark-mark wordmark-mark-light" src="/brand/light/icon-64.png" width={20} height={20} alt="" />
          <img className="wordmark-mark wordmark-mark-dark" src="/brand/dark/icon-64.png" width={20} height={20} alt="" />
          FileKit
        </Link>
        {current && <CategorySwitcher current={current} />}
      </div>
      <TooltipProvider delayDuration={350}>
        <div className="site-actions"><SearchButton /><GitHubLink /><PrivacyStatus /><ThemeMenu /></div>
      </TooltipProvider>
    </header>
    {intake?.notice}
    </>
  );
}
