import { LaunchArticle } from '../../components/launch-article';
import { SupportContact } from '../../components/site-footer';
import { pageMetadata } from '../../lib/launch/metadata';
import { GITHUB_URL } from '../../lib/site-config';

export const metadata = pageMetadata('/about/', 'About FileKit', 'FileKit is an open-source project with on-device file tools and an auditable privacy model.');

export default function About() {
  return <LaunchArticle title="About FileKit" intro="Free, open-source tools for editing and converting images, PDFs, audio, and video in your browser.">
    <section>
      <h2>Who makes FileKit?</h2>
      <p>FileKit is an MIT-licensed project maintained by open-source contributors. Read the source, report issues, or propose changes on GitHub.</p>
      <p><a href={GITHUB_URL}>FileKit on GitHub</a> · <a href="/about/licenses/">Third-party licenses</a></p>
      <SupportContact />
    </section>
    <section>
      <h2>How does FileKit keep files private?</h2>
      <p>The browser reads the files you open and passes them to local workers. FileKit serves its code, codecs, and optional models as static assets. <a href="/privacy/">See how to verify local processing.</a></p>
    </section>
    <section>
      <h2>What can FileKit open?</h2>
      <p>See the <a href="/formats/">supported formats and limits</a> or browse the <a href="/tools/">tool directory</a>.</p>
    </section>
  </LaunchArticle>;
}
