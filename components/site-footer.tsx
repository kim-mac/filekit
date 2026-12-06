import { CONTACT_EMAIL, SOCIAL_URL } from '../lib/site-config';

export function SiteFooter({ contactEmail = CONTACT_EMAIL }: { contactEmail?: string }) {
  return <footer className="home-footer">
    <nav aria-label="FileKit information">
      <a href="/tools/">Tools</a>
      <a href="/about/">About</a>
      <a href="/formats/">Formats</a>
      <a href="/privacy/">Privacy</a>
      <a href="/compare/">Compare</a>
      <a href="/about/licenses/">Licenses</a>
    </nav>
    <p>Bug or feature request? Contact <a href={SOCIAL_URL} target="_blank" rel="noopener noreferrer">@kimwmac on X</a>
      {contactEmail && <> or email <a href={`mailto:${contactEmail}`}>{contactEmail}</a></>}
    </p>
  </footer>;
}
