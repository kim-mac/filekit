import { CONTACT_EMAIL } from '../lib/site-config';

export function SiteFooter({ contactEmail = CONTACT_EMAIL }: { contactEmail?: string }) {
  return <footer className="home-footer">
    <a href="/about/licenses/">Licenses</a>
    <p>Bug or feature request? Contact <a href="https://x.com/kimwmac" target="_blank" rel="noopener noreferrer">@kimwmac on X</a>
      {contactEmail && <> or email <a href={`mailto:${contactEmail}`}>{contactEmail}</a></>}
    </p>
  </footer>;
}
