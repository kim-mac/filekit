import type { ComponentProps, CSSProperties } from 'react';
import { usePreviewHeight } from './preview-height';
import { WorkspaceCard } from './workspace-cards';

export function ImageCanvasCard({ children, onClick, stageId }: Pick<ComponentProps<typeof WorkspaceCard>, 'children' | 'onClick'> & {
  stageId: string;
}) {
  const { height, handle } = usePreviewHeight('filekit-image-canvas-height', 320, 'Resize canvas', stageId);
  return <WorkspaceCard title="Canvas" area="preview" className={`image-canvas-card${height === undefined ? '' : ' has-custom-height'}`}
    onClick={onClick} style={height === undefined ? undefined : { '--image-canvas-height': `${height}px` } as CSSProperties}>
    {children}
    {handle}
  </WorkspaceCard>;
}
