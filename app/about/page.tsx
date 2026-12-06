import { LaunchArticle } from '../../components/launch-article';
import { pageMetadata } from '../../lib/launch/metadata';
import { GITHUB_URL, SOCIAL_URL } from '../../lib/site-config';

export const metadata = pageMetadata('/about/', 'About FileKit', 'FileKit is an open-source project by Kim, with on-device file tools and an auditable privacy model.');

export default function About() {
  return <LaunchArticle title="About FileKit">
    <p>FileKit is a free, open-source toolkit for editing and converting images, PDFs, audio, and video in your browser.</p>
    <section>
      <h2>Who makes FileKit?</h2>
      <p>FileKit is maintained by Kim and contributors. You can read the source, report issues, and propose changes in the MIT-licensed project.</p>
      <p><a href={GITHUB_URL}>FileKit on GitHub</a> · <a href={SOCIAL_URL}>Kim on X</a> · <a href="/about/licenses/">Third-party licenses</a></p>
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
