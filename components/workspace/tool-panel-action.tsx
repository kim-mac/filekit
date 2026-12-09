import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const ToolPanelFooter = createContext<HTMLElement | null>(null);

export function ToolPanelAction({ children }: { children: ReactNode }) {
  const footer = useContext(ToolPanelFooter);
  return footer ? createPortal(children, footer) : children;
}
