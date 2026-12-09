import { useId, type ComponentProps, type ReactNode } from 'react';
import { Card } from '../ui/card';
import { ToolPanel, useDesktopToolsLayout } from './tool-panel';
import { useWorkspaceToolList, WorkspaceToolListToggle } from './workspace-sidebars';
import type { CategoryRegistry } from '../../lib/core/registry';

type CardArea = 'preview' | 'file' | 'settings' | 'export';

export function WorkspaceCard({ title, area, actions, children, className, style, onClick, id: cardId }: {
  title: string;
  area: CardArea;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  style?: ComponentProps<typeof Card>['style'];
  onClick?: ComponentProps<typeof Card>['onClick'];
  id?: string;
}) {
  const id = useId();
  return <Card id={area === 'export' ? 'export' : cardId} className={`workspace-card ${area}-panel${className ? ` ${className}` : ''}`} style={style}
    role="region" aria-labelledby={id} onClick={onClick}
    tabIndex={area === 'export' ? -1 : undefined}>
    <div className="panel-heading"><h2 id={id}>{title}</h2>{actions}</div>
    {children}
  </Card>;
}

export function PreviewToolbar({ children }: { children: ReactNode }) {
  return <div className="workspace-preview-toolbar">{children}</div>;
}

export function WorkspaceTools<State, Context>(props: ComponentProps<typeof ToolPanel<State, Context>> & {
  registry: CategoryRegistry<State, Context>;
}) {
  const desktop = useDesktopToolsLayout('(width >= 840px) and (not (any-pointer: coarse))');
  const listId = useId();
  const { collapsed, toggle } = useWorkspaceToolList(props.registry.category, desktop);
  return <WorkspaceCard title="Tools" area="settings" actions={desktop && <WorkspaceToolListToggle title="tools"
    collapsed={collapsed} controls={listId} onClick={toggle} />}>
    <ToolPanel {...props} verticalLayout="(width >= 1366px) and (not (any-pointer: coarse))"
      inlineToolList={desktop ? { id: listId, collapsed } : undefined} />
  </WorkspaceCard>;
}
