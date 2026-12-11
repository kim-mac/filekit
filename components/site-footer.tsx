import { CONTACT_EMAIL, SOCIAL_URL } from '../lib/site-config';

export function SupportContact({ email = CONTACT_EMAIL }: { email?: string }) {
  return <p>Bug or feature request? Contact <a href={SOCIAL_URL} target="_blank" rel="noopener noreferrer">@kimwmac on X</a>
    {email && <> or email <a href={`mailto:${email}`}>{email}</a></>}
  </p>;
}

export function SiteFooter({ contactEmail = CONTACT_EMAIL, toolLinks = [] }: {
  contactEmail?: string;
  toolLinks?: readonly { label: string; href: string }[];
}) {
  return <footer className="home-footer">
    <nav aria-label="FileKit information">
      <a href="/tools/">Tools</a>
      <a href="/about/">About</a>
      <a href="/formats/">Formats</a>
      <a href="/privacy/">Privacy</a>
      <a href="/compare/">Compare</a>
      <a href="/changelog/">Changelog</a>
      <a href="/about/licenses/">Licenses</a>
      {toolLinks.map(({ label, href }) => <a key={href} href={href}>{label}</a>)}
    </nav>
    <SupportContact email={contactEmail} />
  </footer>;
}
