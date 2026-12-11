import { LaunchArticle } from '../../components/launch-article';
import { StructuredData } from '../../components/structured-data';
import { changelog } from '../../lib/launch/changelog';
import { pageMetadata } from '../../lib/launch/metadata';
import { webPageSchema } from '../../lib/launch/page-schema';

export const metadata = pageMetadata('/changelog/', 'FileKit Changelog',
  'See what’s new in FileKit’s browser-based image, PDF, audio, and video tools, including features and fixes since launch.');

export default function ChangelogPage() {
  return <>
    <StructuredData nodes={[webPageSchema(metadata)]} />
    <LaunchArticle title="FileKit changelog">
      {changelog.map(({ date, changes }) => <section key={date}>
        <h2><time dateTime={date}>{date}</time></h2>
        <ul>{changes.map(change => <li key={change}>{change}</li>)}</ul>
      </section>)}
    </LaunchArticle>
  </>;
}
