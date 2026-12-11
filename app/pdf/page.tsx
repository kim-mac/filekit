import { categoryMetadata } from '../../lib/launch/metadata';
import { CategoryToolLinks } from '../../components/category-tool-links';
import { StructuredData } from '../../components/structured-data';
import { PdfWorkspace } from '../../components/workspace/pdf/pdf-workspace';
import { webPageSchema } from '../../lib/launch/page-schema';
import '../../components/workspace/pdf/pdf-workspace.css';

export const metadata = categoryMetadata.pdf;

export default function PdfPage() {
  return <>
    <StructuredData nodes={[webPageSchema(metadata)]} />
    <PdfWorkspace />
    <CategoryToolLinks category="pdf" />
  </>;
}
