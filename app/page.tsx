import Link from 'next/link';
import { ArrowUpRight, AudioLines, FileText, Image, Video } from 'lucide-react';
import { categories } from '../lib/core/categories';
import { Card } from '../components/ui/card';
import { SiteHeader } from '../components/site-header';

const icons = { image: Image, pdf: FileText, audio: AudioLines, video: Video };

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main className="home page-container">
        <div className="home-intro">
          <h1>FileKit<span>.</span></h1>
          <p>File tools that run on your device.</p>
        </div>
        <section className="category-grid" aria-label="Tool categories">
          {categories.map(({ id, name, description, href }) => {
            const Icon = icons[id];
            return (
              <Link key={id} href={href} prefetch={false} className="category-active">
                <Card className="category-card">
                  <div className="category-top">
                    <span className="category-icon"><Icon size={22} aria-hidden /></span>
                    <ArrowUpRight size={20} aria-hidden />
                  </div>
                  <h2>{name}</h2>
                  <p>{description}</p>
                </Card>
              </Link>
            );
          })}
        </section>
        <footer className="home-footer"><Link href="/about/licenses" prefetch={false}>Licenses</Link></footer>
      </main>
    </>
  );
}
