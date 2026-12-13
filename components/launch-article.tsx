import '../app/astra.css';
import { SiteHeader } from './site-header';
import type { ReactNode } from 'react';

export function LaunchArticle({ title, intro, children, astra = true }: { astra?: boolean; title: string; intro?: string; children: ReactNode }) {
  const content = <>
    <SiteHeader />
    <main className="page-container launch-article reference-page">
      <article>
        <header className="reference-intro"><h1>{title}</h1>{intro && <p>{intro}</p>}</header>
        {children}
      </article>
    </main>
  </>;
  return astra ? <div className="astra">{content}</div> : content;
}

export function ReferenceTable({ caption, children }: { caption: string; children: ReactNode }) {
  return <div className="reference-table" role="region" aria-label={caption} tabIndex={0}>
    <table>
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  </div>;
}
