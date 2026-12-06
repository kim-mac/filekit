import { categoryMetadata } from '../../lib/launch/metadata';
import { PdfWorkspace } from '../../components/workspace/pdf/pdf-workspace';
import '../../components/workspace/pdf/pdf-workspace.css';

export const metadata = categoryMetadata.pdf;

export default function PdfPage() {
  return <PdfWorkspace />;
}
