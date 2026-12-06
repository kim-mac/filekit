import { LaunchArticle } from '../../components/launch-article';
import { categories } from '../../lib/core/categories';
import { formatName } from '../../lib/launch/catalog';
import { formats } from '../../lib/launch/formats';
import { pageMetadata } from '../../lib/launch/metadata';

export const metadata = pageMetadata('/formats/', 'Supported file formats and limits · FileKit', 'Check supported image, PDF, audio, and video inputs, export formats, and device limits in FileKit.');

export default function Formats() {
  return <LaunchArticle title="Supported formats and limits">
    <p>FileKit opens and exports the formats below on your device. A file’s internal codec, browser support, and available memory can affect what opens or exports successfully.</p>
    <div className="table-scroll">
      <table>
        <caption>Supported input and output formats by workspace</caption>
        <thead><tr><th scope="col">Workspace</th><th scope="col">Input</th><th scope="col">Export</th></tr></thead>
        <tbody>{categories.map(({ id, name, href }) => <tr key={id}>
          <th scope="row"><a href={href}>{name}</a></th>
          <td>{formats[id].input.map(formatName).join(', ')}</td>
          <td>{formats[id].output.map(formatName).join(', ')}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <section>
      <h2>What limits apply?</h2>
      <ul>{categories.map(({ id, name }) => <li key={id}><strong>{name}</strong> — {formats[id].detail}</li>)}</ul>
    </section>
    <p><a href="/tools/">Browse editing and format conversion tools</a></p>
  </LaunchArticle>;
}
