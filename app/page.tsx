import { Code, ShieldCheck, UserX } from 'lucide-react';
import { HomeIntake } from '../components/home-intake';
import { CategoryGrid } from '../components/category-grid';
import { SiteFooter } from '../components/site-footer';
import { SiteHeader } from '../components/site-header';
import { categories } from '../lib/core/categories';
import { featuredToolLinks } from '../lib/launch/tool-links';
import styles from './home.module.css';

const topTools = categories.map(({ id }) => featuredToolLinks(id)[0]);

export default function HomePage() {
  return (
    <div className="home-page">
      <SiteHeader />
      <div className={`home page-container ${styles.landing}`}>
        <main>
          <div className="home-hero">
            <div className="home-intro">
              <h1>FileKit<span>.</span></h1>
              <p>File tools that run on your device.</p>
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
        <SiteFooter toolLinks={topTools} />
      </div>
    </div>
  );
}
