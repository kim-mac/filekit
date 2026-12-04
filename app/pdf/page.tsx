import type { Metadata } from 'next';
import { PdfWorkspace } from '../../components/workspace/pdf/pdf-workspace';
import '../../components/workspace/pdf/pdf-workspace.css';

export const metadata: Metadata = { title: 'PDF · FileKit' };

export default function PdfPage() {
  return <PdfWorkspace />;
}
