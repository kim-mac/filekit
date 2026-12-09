import type { ComponentProps, ReactNode } from 'react';
import { WorkspaceCard } from './workspace-cards';

export function ImageCanvasCard({ children, onClick, handle }: Pick<ComponentProps<typeof WorkspaceCard>, 'children' | 'onClick'> & {
  handle: ReactNode;
}) {
  return <WorkspaceCard title="Canvas" area="preview" className="image-canvas-card desktop-preview-resize" onClick={onClick}>
    {children}
    {handle}
  </WorkspaceCard>;
}
