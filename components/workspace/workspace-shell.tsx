import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { TooltipProvider } from '../ui/tooltip';
import { WorkspaceProgress } from './workspace-progress';

export function WorkspaceShell({ title, description, icon: Icon, picker, children, locked, onFiles, columns, previewHeight, embedded }: {
  embedded?: boolean;
  title: string;
  description: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  picker: ReactNode;
  children: ReactNode;
  locked: boolean;
  onFiles: (files: File[]) => void;
  columns?: { category: string; leftCollapsed: boolean; rightCollapsed: boolean; theater: boolean };
  previewHeight?: number;
}) {
  const [dragging, setDragging] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const layout = grid.current;
    if (!layout) return;

    const frame = layout.closest('.workspace')!;
    const footerCards = Array.from(layout.querySelectorAll(':scope > :is(.file-panel, .export-panel)'));
    const measure = () => {
      // Use document coordinates so scrolling a short window does not resize the editor.
      const top = layout.getBoundingClientRect().top + window.scrollY;
      const footer = Math.max(0, ...footerCards.map(card => card.getBoundingClientRect().height));
      const gap = Number.parseFloat(getComputedStyle(layout).rowGap);
      const padding = Number.parseFloat(getComputedStyle(frame).paddingBottom);
      layout.style.setProperty('--workspace-top', `${top}px`);
      layout.style.setProperty('--workspace-footer', `${footer + gap + padding}px`);
    };

    const observer = new ResizeObserver(measure);
    observer.observe(layout);
    footerCards.forEach(card => observer.observe(card));
    measure();
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  const depth = useRef(0);
  const Frame = embedded ? 'section' : 'main';
  return (
    <Frame aria-label={embedded ? title + ' workspace' : undefined} inert={embedded && !mounted} className={`workspace page-container ${dragging ? 'is-dragging' : ''}`}
      onDragEnter={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        depth.current++;
        if (!locked) setDragging(true);
      }}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = locked ? 'none' : 'copy';
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDragging(false);
      }}
      onDrop={event => {
        const handled = event.defaultPrevented;
        event.preventDefault();
        depth.current = 0;
        setDragging(false);
        if (!handled && !locked) onFiles(Array.from(event.dataTransfer.files));
      }}>
      {embedded ? picker : <div className="workspace-heading">
        <div className="workspace-title">
          <span className="workspace-icon"><Icon size={24} aria-hidden /></span>
          <div><h1>{title}</h1><p>{description}</p></div>
        </div>
        {picker}
      </div>}
      <TooltipProvider delayDuration={500}><WorkspaceProgress>
        <div ref={grid} className={columns ? 'workspace-grid workspace-columns' : 'workspace-grid'}
          style={previewHeight === undefined ? undefined : { '--workspace-custom-height': `${previewHeight}px` } as CSSProperties}
          data-category={columns?.category} data-left-collapsed={columns?.leftCollapsed}
          data-right-collapsed={columns?.rightCollapsed} data-theater={columns?.theater}>{children}</div>
      </WorkspaceProgress></TooltipProvider>
    </Frame>
  );
}
