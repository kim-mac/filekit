import { notFound } from 'next/navigation';
import { LaunchArticle, ReferenceTable } from '../../../components/launch-article';
import { toolHref } from '../../../lib/launch/catalog';
import { comparisons } from '../../../lib/launch/comparisons';
import { pageMetadata } from '../../../lib/launch/metadata';
import { GITHUB_URL } from '../../../lib/site-config';

type Props = { params: Promise<{ alternative: string }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(comparisons).map(alternative => ({ alternative }));
}

async function getComparison({ params }: Props) {
  const { alternative } = await params;
  if (!Object.hasOwn(comparisons, alternative)) notFound();
  return { alternative, ...comparisons[alternative] };
}

export async function generateMetadata(props: Props) {
  const { alternative, name, task } = await getComparison(props);
  return pageMetadata('/compare/' + alternative + '/', 'FileKit vs ' + name, 'Compare FileKit and ' + name + ' for ' + task + ', including processing, accounts, limits, licensing, and pricing.');
}

export default async function CompareAlternative(props: Props) {
  const { name, task, tool, checked, facts } = await getComparison(props);
  return <LaunchArticle title={'FileKit vs ' + name} intro={`Compare file processing, accounts, limits, licensing, and pricing for ${task}.`}>
    <section>
      <h2>Web tool comparison</h2>
      <p className="reference-meta">Last checked <time dateTime={checked}>{checked}</time></p>
      <ReferenceTable caption={`Web tool comparison for ${task}`}>
        <thead><tr><th scope="col">Feature</th><th scope="col">FileKit</th><th scope="col">{name}</th></tr></thead>
        <tbody>{facts.map(({ label, filekit, other, source }) => <tr key={label}>
          <th scope="row">{label}</th><td>{filekit}</td>
          <td>{other} <a className="reference-meta" href={source} aria-label={name + ' source for ' + label.toLowerCase()}>Source</a></td>
        </tr>)}</tbody>
      </ReferenceTable>
    </section>
    <section>
      <h2>FileKit tools and documentation</h2>
      <p><a href={toolHref(tool)}>Open the FileKit tool</a> · <a href={GITHUB_URL}>FileKit source and MIT license</a> · <a href="/formats/">FileKit limits</a></p>
    </section>
  </LaunchArticle>;
}
