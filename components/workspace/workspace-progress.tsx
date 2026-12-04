import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import type { ToolProgress } from '../../lib/core/contracts';
import { Button } from '../ui/button';
import { JobProgress } from '../ui/job-progress';
import './workspace-progress.css';

export interface WorkspaceJob {
  update: ToolProgress;
  label: string;
  cancelLabel: string;
  cancel: () => void;
  statusClass?: string;
  file?: { index: number; total: number };
}

type ActiveJob = { anchor: HTMLDivElement; job: WorkspaceJob };
const RegisterJob = createContext<Dispatch<SetStateAction<ActiveJob | undefined>> | null>(null);
const PreviewJob = createContext<WorkspaceJob | undefined>(undefined);

export function WorkspaceProgress({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActiveJob>();
  const [visibility, setVisibility] = useState<{ anchor: HTMLDivElement; visible: boolean }>();
  const anchor = active?.anchor;
  useEffect(() => {
    if (!anchor) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisibility({ anchor, visible: entry.intersectionRatio >= .5 });
    }, { threshold: .5 });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [anchor]);

  return <RegisterJob.Provider value={setActive}>
    <PreviewJob.Provider value={active?.job}>{children}</PreviewJob.Provider>
    {active && visibility?.anchor === anchor && !visibility?.visible && (
      <div className="workspace-progress-toast">
        <JobProgress update={active.job.update} file={active.job.file} label="Floating operation progress" compact showElapsed={false} />
        <Button type="button" variant="outline" aria-label="Cancel floating operation" onClick={active.job.cancel}>Cancel</Button>
      </div>
    )}
  </RegisterJob.Provider>;
}

export function InlineWorkspaceProgress({ job }: { job: WorkspaceJob }) {
  const register = useContext(RegisterJob);
  const anchor = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (anchor.current) register?.({ anchor: anchor.current, job });
  }, [job, register]);
  useLayoutEffect(() => {
    const node = anchor.current;
    return () => register?.(previous => previous?.anchor === node ? undefined : previous);
  }, [register]);

  return <div className="workspace-progress-inline" ref={anchor}>
    <JobProgress update={job.update} label={job.label} statusClass={job.statusClass} file={job.file} />
    <Button type="button" variant="outline" onClick={job.cancel}>{job.cancelLabel}</Button>
  </div>;
}

export function WorkspacePreviewProgress() {
  const job = useContext(PreviewJob);
  if (!job) return null;
  return <div className="workspace-progress-preview">
    <div className="workspace-progress-overlay">
      <JobProgress update={job.update} file={job.file} label="Preview operation progress" compact />
      <Button type="button" variant="outline" aria-label="Cancel preview operation" onClick={job.cancel}>Cancel</Button>
    </div>
  </div>;
}

export function WorkspacePreviewStage({ children }: { children: ReactNode }) {
  return <div className="workspace-progress-host">{children}<WorkspacePreviewProgress /></div>;
}

export function workerProgress(update: ToolProgress & { index?: number; count?: number }) {
  const { step, fraction, totalSteps, index, count } = update;
  return {
    update: { ...update, fraction: fraction === undefined ? undefined : (step - 1 + fraction) / totalSteps },
    file: index && count ? { index, total: count } : undefined,
  };
}
