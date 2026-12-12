'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, AudioLines, FileText, Image, Music, PanelsTopLeft, Video } from 'lucide-react';
import { categories } from '../lib/core/categories';
import type { ToolDefinition } from '../lib/core/contracts';
import { audioTools } from '../lib/tools/audio';
import { imageTools } from '../lib/tools/image';
import { pdfTools } from '../lib/tools/pdf';
import { videoTools } from '../lib/tools/video';
import { socialHref, socialHomeTools } from '../lib/social/presets';
import { socialTools } from '../lib/tools/social';
import { Card } from './ui/card';

const icons = { image: Image, pdf: FileText, audio: AudioLines, video: Video, social: PanelsTopLeft };
const registries = { image: imageTools, pdf: pdfTools, audio: audioTools, video: videoTools };
const initialToolCount = 8;

type ToolChip = Pick<ToolDefinition<unknown, unknown, unknown>, 'id' | 'name' | 'icon'> & { href: string };

function ToolChips({ tools, children }: { tools: readonly ToolChip[]; children?: ReactNode }) {
  return <ul className="category-tools" role="list">
    {tools.map(({ id, name, icon: Icon, href }) => <li key={id}>
      <a className="tool-chip" href={href}><Icon size={14} aria-hidden />{name}</a>
    </li>)}
    {children}
  </ul>;
}

export function CategoryGrid() {
  return <section className="category-grid" aria-label="Tool categories">
    {categories.map(({ id, name, href }) => {
      const Icon = icons[id];
      const tools: ToolChip[] = id === 'social' ? socialHomeTools.map(({ platform, tool, name }) => ({
        id: `${platform}-${tool}`, name, href: socialHref(platform, tool), icon: socialTools[platform].get(tool).icon,
      })) : registries[id].list()
        .filter(({ id: toolId }) => id !== 'image' || !['markup', 'adjust'].includes(toolId))
        .map(({ id: toolId, name, icon }) => ({
          id: toolId, name: id === 'image' && toolId === 'compress' ? 'Compress' : name, icon,
          href: `${href}?tool=${encodeURIComponent(toolId)}`,
        }));
      if (id === 'image' || id === 'audio') {
        const { icon } = registries[id].get('convert');
        tools.push({ id: 'convert', name: 'Convert format', icon, href: `${href}#export` });
      }
      if (id === 'audio') tools.push({ id: 'extract', name: 'Extract', icon: Music, href: `${href}?tool=extract` });
      // Show the Text chip within the existing Images chip limit.
      const visibleToolCount = id === 'image' ? initialToolCount + 1 : initialToolCount;
      const remaining = tools.slice(visibleToolCount);
      const overflow = remaining.length > 0 && <details className="category-more">
        <summary><span className="category-more-label">+{remaining.length} more</span><span className="category-less-label">Show less</span></summary>
        <ToolChips tools={remaining} />
      </details>;
      return <Card key={id} className="category-card">
        <Link className="category-link" data-stretched-link href={href} prefetch={false}>
          <div className="category-top" aria-hidden="true">
            <span className="category-icon"><Icon size={22} /></span><ArrowUpRight size={20} />
          </div>
          <h2>{name}</h2>
        </Link>
        <ToolChips tools={tools.slice(0, visibleToolCount)}>
          {id === 'image' && overflow && <li className="category-overflow">{overflow}</li>}
        </ToolChips>
        {id !== 'image' && overflow}
      </Card>;
    })}
  </section>;
}
