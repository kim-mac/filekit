import './astra.css';
import { Code, ShieldCheck, UserX } from 'lucide-react';
import { HomeIntake } from '../components/home-intake';
import { CategoryGrid } from '../components/category-grid';
import { SiteHeader } from '../components/site-header';
import { StructuredData } from '../components/structured-data';
import { homeMetadata } from '../lib/launch/metadata';
import { webPageSchema } from '../lib/launch/page-schema';
import { TAGLINE } from '../lib/site-config';

export default function HomePage() {
  return (
    <div className="home-page astra">
      <StructuredData nodes={[webPageSchema(homeMetadata)]} />
      <SiteHeader />
      <div className="home page-container">
        <main>
          <div className="home-hero">
            <div className="home-intro">
              <div className="home-wordmark" role="img" aria-label="FileKit">FileKit<span>.</span></div>
              <h1>{TAGLINE}</h1>
              <p className="mt-3">FileKit is a free, open-source collection of file tools for images, PDFs, audio, video and social images. Everything runs directly on your device: your files are never sent to a server and no account is needed. Once loaded, the tools keep working offline.</p>
              <ul className="home-values" role="list">
                <li><UserX size={15} aria-hidden />No account</li>
                <li><Code size={15} aria-hidden />Open source</li>
                <li><ShieldCheck size={15} aria-hidden />Local</li>
              </ul>
            </div>
            <HomeIntake />
          </div>
          <CategoryGrid />
        </main>
      </div>
    </div>
  );
}
