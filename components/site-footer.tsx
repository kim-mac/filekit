'use client';

import { usePathname } from 'next/navigation';
import { CONTACT_EMAIL, GITHUB_URL, SITE_NAME, SOCIAL_URL, TAGLINE } from '../lib/site-config';
import styles from './site-footer.module.css';

export function SupportContact({ email = CONTACT_EMAIL }: { email?: string }) {
  return <p>Bug or feature request? Contact <a href={SOCIAL_URL} target="_blank" rel="noopener noreferrer">@kimwmac on X</a>
    {email && <> or email <a href={`mailto:${email}`}>{email}</a></>}
  </p>;
}

const popular = [
  ['Compress image', 'compress-image'], ['Compress PDF', 'compress-pdf'], ['Convert audio', 'convert-audio'],
  ['Trim video', 'trim-video'], ['Social image resizer', 'social-media-image-resizer'],
];

export function SiteFooter({ related }: { related: Record<string, [string, string][]> }) {
  const path = usePathname();
  const links = [...popular, ...(related[path] ?? [])];
  return <footer className={`page-container ${styles.footer}`}>
    <div className={styles.content}>
      <div className={styles.brand}>
        <strong>{SITE_NAME}</strong>
        <p>{TAGLINE} Open source.</p>
      </div>
      <nav className={styles.groups} aria-label="Footer">
        <div>
          <h2>Product</h2>
          <ul role="list">
            <li><a href="/tools/">Tools</a></li>
            <li><a href="/formats/">Formats</a></li>
            <li><a href="/compare/">Compare</a></li>
            <li><a href="/changelog/">Changelog</a></li>
          </ul>
        </div>
        <div>
          <h2>Popular tools</h2>
          <ul role="list">
            {links.map(([label, slug]) => <li key={slug}><a href={'/tools/' + slug + '/'}>{label}</a></li>)}
          </ul>
        </div>
        <div>
          <h2>About</h2>
          <ul role="list">
            <li><a href="/about/">About</a></li>
            <li><a href="/privacy/">Privacy</a></li>
            <li><a href="/about/licenses/">Licenses</a></li>
            <li><a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">GitHub</a></li>
          </ul>
        </div>
        <div>
          <h2>Contact</h2>
          <ul role="list">
            <li><a href={SOCIAL_URL} target="_blank" rel="noopener noreferrer">@kimwmac on X</a></li>
            <li><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></li>
          </ul>
        </div>
      </nav>
    </div>
    <p className={styles.support}>Bug or feature request? Reach out on X or by email.</p>
  </footer>;
}
