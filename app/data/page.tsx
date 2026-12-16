import '../astra.css';
import '../../components/workspace/workspace-sidebars.css';
import './data.css';
import { SiteHeader } from '../../components/site-header';
import { StructuredData } from '../../components/structured-data';
import { DataWorkspace } from '../../components/workspace/data-workspace';
import { categoryMetadata } from '../../lib/launch/metadata';
import { webPageSchema } from '../../lib/launch/page-schema';

export const metadata = categoryMetadata.data;

export default function DataPage() {
  return <div className="images-page data-page editor-page astra">
    <StructuredData nodes={[webPageSchema(metadata)]} />
    <SiteHeader current="data" />
    <div data-accent="green"><DataWorkspace /></div>
  </div>;
}
