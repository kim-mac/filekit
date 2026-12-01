import type { EditCommand } from '../../core/contracts';
import type { CompressionOptions } from './compression';
import type { PdfMetadata } from './metadata';
import type { PageRef } from './pages';
import type { PdfPermissions } from './security';

export type SecurityRequest =
  | { kind: 'protect'; password: Uint8Array; permissions: PdfPermissions }
  | { kind: 'unlock'; password: Uint8Array };

export type DocumentOperation =
  | { kind: 'metadata'; value: PdfMetadata | null }
  | { kind: 'compress'; value: CompressionOptions }
  | { kind: 'protect'; blob: Blob }
  | { kind: 'unlock'; source?: string; pages?: PageRef[] };

const documentTools = new Set(['compress', 'metadata', 'protect', 'unlock']);
export const isDocumentOperation = (command: EditCommand) => documentTools.has(command.toolId);

export function documentOptions(commands: readonly EditCommand[]) {
  const checkpoint = commands.findLastIndex(command => command.toolId === 'unlock' &&
    Boolean((command.options as Extract<DocumentOperation, { kind: 'unlock' }>).source));
  const applied = checkpoint < 0 ? commands : commands.slice(checkpoint + 1);
  const compression = applied.findLast(command => command.toolId === 'compress')?.options as
    Extract<DocumentOperation, { kind: 'compress' }> | undefined;
  const metadata = applied.findLast(command => command.toolId === 'metadata')?.options as
    Extract<DocumentOperation, { kind: 'metadata' }> | undefined;
  const security = commands.findLast(command => command.toolId === 'protect' || command.toolId === 'unlock')?.options as
    Extract<DocumentOperation, { kind: 'protect' | 'unlock' }> | undefined;
  return { compression: compression?.value, metadata: metadata?.value, protectedPdf: security?.kind === 'protect' ? security.blob : undefined };
}
