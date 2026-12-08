import { LaunchArticle, ReferenceTable } from '../../components/launch-article';
import { comparisons } from '../../lib/launch/comparisons';
import { pageMetadata } from '../../lib/launch/metadata';

export const metadata = pageMetadata('/compare/', 'Compare FileKit with other file tools', 'Compare how FileKit and other web tools handle file processing, accounts, limits, and pricing.');

export default function Compare() {
  return <LaunchArticle title="Compare web file tools" intro="Compare FileKit with other web tools for common tasks.">
    <section>
      <h2>Where files are processed</h2>
      <p>Each comparison refers to the named web tool and its published documentation.</p>
      <ReferenceTable caption="Where FileKit and other web tools process files">
        <thead><tr><th scope="col">Comparison</th><th scope="col">Task</th><th scope="col">FileKit</th><th scope="col">Other tool</th></tr></thead>
        <tbody>{Object.entries(comparisons).map(([slug, { name, task, facts: [processing], checked }]) => <tr key={slug}>
          <th scope="row"><a href={'/compare/' + slug + '/'}>FileKit and {name}</a>
            <small className="reference-meta">Checked <time dateTime={checked}>{checked}</time></small>
          </th>
          <td>{task}</td><td>{processing.filekit}</td>
          <td>{processing.other} <a className="reference-meta" href={processing.source} aria-label={`Source for ${name} file processing`}>Source</a></td>
        </tr>)}</tbody>
      </ReferenceTable>
    </section>
  </LaunchArticle>;
}
