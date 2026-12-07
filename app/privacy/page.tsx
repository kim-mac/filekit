import { LaunchArticle } from '../../components/launch-article';
import { pageMetadata } from '../../lib/launch/metadata';
import { CONTACT_EMAIL, GITHUB_URL } from '../../lib/site-config';

export const metadata = pageMetadata('/privacy/', 'Privacy and local file processing · FileKit', 'FileKit processes files in your browser and uses no accounts, cookies or analytics beacons. Verify local processing yourself.');

export default function Privacy() {
  return <LaunchArticle title="FileKit privacy" intro="Files you open, edit, and export in FileKit stay on your device.">
    <section>
      <h2>What stays in my browser?</h2>
      <p>Original files, file names, previews, extracted metadata, edit history, and outputs stay local. Workspace edits live in tab memory. FileKit can remember settings such as your theme, recent tool links, and signature assets you explicitly choose to save locally.</p>
      <p>FileKit uses no accounts, tracking cookies, third-party scripts, or analytics beacons.</p>
    </section>
    <section>
      <h2>What does the server see?</h2>
      <p>Cloudflare serves the static site. Its edge receives standard request information, including IP address, browser headers, requested page or asset paths, and timing. Optional codecs and models download from the same origin. FileKit sends no file contents or file names in these requests.</p>
    </section>
    <section>
      <h2>How can I check that a file stays local?</h2>
      <p>FileKit's Content Security Policy enforces the no-upload design by blocking browser connections to other origins with <code>connect-src 'self'</code>. The site only serves static files. Its service worker limits requests to same-origin reads for known pages and assets.</p>
      <ol>
        <li>Open your browser’s developer tools and select Network. Reload, select the document request, and look for <code>Content-Security-Policy</code> under Response Headers.</li>
        <li>Open a sample file, edit it, and export it. Look for same-origin reads of the app and its assets. File processing sends no upload requests.</li>
        <li>In the Console, try <code>fetch('https://example.com/')</code> without any file data. The browser should report that the Content Security Policy blocked it.</li>
        <li>After the assets you need are ready, turn on airplane mode or switch your browser offline. Repeat the edit and export on the same page.</li>
      </ol>
      <p><a href={GITHUB_URL}>Read the FileKit source on GitHub</a></p>
    </section>
    <section>
      <h2>Privacy questions</h2>
      <p>Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </section>
  </LaunchArticle>;
}
