import { LaunchArticle, ReferenceTable } from '../../components/launch-article';
import { categories } from '../../lib/core/categories';
import { formatName, taskPages, toolHref } from '../../lib/launch/catalog';
import { formatFacts, type FormatId } from '../../lib/launch/format-facts';
import { formats } from '../../lib/launch/formats';
import { pageMetadata } from '../../lib/launch/metadata';
import { isConversion } from '../../lib/launch/tool-links';

export const metadata = pageMetadata('/formats/', 'Supported file formats and limits · FileKit', 'Check supported image, PDF, audio, and video inputs, export formats, and device limits in FileKit.');

const notes: Record<string, string> = {
  jpg: 'Also called JPEG.',
  gif: 'Animated input uses the first frame in Images.',
  heic: 'HEIF files are also accepted.',
  m4a: 'Audio export uses AAC.',
  ogg: 'Audio export uses Opus.',
  opus: 'Opus audio in an Ogg container with the .opus extension.',
  webm: 'Audio export uses Opus. Video codec support depends on your browser.',
  'webp (animated)': 'Export from the animation tool.',
  txt: 'Plain text.',
  md: 'Markdown text.',
  docx: 'Microsoft Word document.',
};

export default function Formats() {
  return <LaunchArticle title="Supported formats and limits" intro="See which formats FileKit opens and exports in each workspace.">
    {categories.map(({ id, name, href }) => {
      const input: readonly string[] = formats[id].input;
      const output: readonly string[] = formats[id].output;
      const conversions = taskPages.filter(page => page.workspace.category === id && !page.parent && isConversion(page));
      return <section key={id}>
        <h2><a href={href}>{name}</a></h2>
        <ReferenceTable caption={`${name} input and export formats`}>
          <thead><tr><th scope="col">Format</th><th scope="col">What you can do</th><th scope="col">Notes</th></tr></thead>
          <tbody>{[...new Set([...input, ...output])].map(format => {
            const fact = formatFacts[(format === 'webp (animated)' ? 'webp' : format) as FormatId];
            const label = format === 'webp (animated)' ? 'WebP (animated)' : formatName(format);
            return <tr key={format}>
              <th scope="row">{label}</th>
              <td>{input.includes(format) ? (output.includes(format) ? 'Open and export' : 'Open') : 'Export'}</td>
              <td>{notes[format] ?? fact.about} {fact.features} <a href={fact.source} aria-label={`${label} format reference`}>Format reference</a></td>
            </tr>;
          })}</tbody>
        </ReferenceTable>
        <details>
          <summary>{name} conversion pages</summary>
          <ul>{conversions.map(({ slug, task }) => <li key={slug}><a href={toolHref(slug)}>{task}</a></li>)}</ul>
        </details>
      </section>;
    })}
    <section>
      <h2>What limits apply?</h2>
      <p>A file’s internal codec, browser support, and available memory can affect what opens or exports successfully.</p>
      <ul>{categories.map(({ id, name }) => <li key={id}><strong>{name}</strong> — {formats[id].detail}</li>)}</ul>
    </section>
    <p><a href="/tools/">Browse editing and format conversion tools</a></p>
  </LaunchArticle>;
}
