import { SiteHeader } from './site-header';
import { SiteFooter } from './site-footer';
import type { ReactNode } from 'react';

export function LaunchArticle({ title, children }: { title: string; children: ReactNode }) {
  return <>
    <SiteHeader />
    <main className="page-container launch-article">
      <article><h1>{title}</h1>{children}</article>
    </main>
    <div className="page-container"><SiteFooter /></div>
  </>;
}
