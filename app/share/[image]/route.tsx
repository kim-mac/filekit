import { readFile } from 'node:fs/promises';
import { ImageResponse } from 'next/og';
import { taskPages } from '../../../lib/launch/catalog';
import { TAGLINE } from '../../../lib/site-config';

const titles = new Map<string, string>([
  ['filekit', TAGLINE], ['images', 'Image tools'], ['pdf', 'PDF tools'], ['audio', 'Audio tools'], ['video', 'Video tools'],
  ['social', 'Social image tools'],
  ...taskPages.map(({ slug, task }) => [slug, task] as const),
]);
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return [...titles.keys()].map(slug => ({ image: slug + '.png' }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ image: string }> }) {
  const { image } = await params;
  const title = titles.get(image.replace(/\.png$/, ''));
  if (!title) return new Response(null, { status: 404 });
  const logo = await readFile('public/brand/light/icon-192.png', 'base64');
  return new ImageResponse(<div style={{
    background: '#f2f9f4', color: '#17251c', width: '100%', height: '100%', display: 'flex',
    flexDirection: 'column', justifyContent: 'center', padding: '76px 92px', borderBottom: '24px solid #167744',
  }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
      <img src={'data:image/png;base64,' + logo} width={96} height={96} alt="" />
      <div style={{ fontSize: 62, fontWeight: 700 }}>FileKit</div>
    </div>
    <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.08, marginTop: 34 }}>{title}</div>
    {title !== TAGLINE && <div style={{ color: '#126c3c', fontSize: 32, marginTop: 32 }}>{TAGLINE}</div>}
    <div style={{ fontSize: 26, marginTop: 30 }}>filekit.xyz</div>
  </div>, { width: 1200, height: 630 });
}
