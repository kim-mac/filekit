import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { isMobileDevice } from '../../lib/core/device';
import { processingMessage } from '../../lib/core/processing-error';
import type { EditCommand, ToolProgress } from '../../lib/core/contracts';
import type { CategoryRegistry } from '../../lib/core/registry';
import { Button } from '../ui/button';
import { Notice } from '../ui/notice';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { InlineWorkspaceProgress, type WorkspaceJob } from './workspace-progress';

const desktopTools = '(min-width: 840px) and (not (any-pointer: coarse))';

function useVerticalTools(query: string) {
  const subscribe = useCallback((update: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return useSyncExternalStore(subscribe, () => !isMobileDevice() && window.matchMedia(query).matches, () => false);
}

export function ToolPanel<State, Context>({
  registry, session, onBusyChange, onToolChange, selectedTool, disabled, allowedTools, emptyMessage = 'Add an image to start',
  verticalLayout = desktopTools, navigation, actionProgress,
}: {
  registry: CategoryRegistry<State, Context>;
  session?: {
    context: Context;
    initialOptions: Readonly<Record<string, unknown>>;
    revision: object;
    onApply: (command: EditCommand) => void;
  };
  onBusyChange?: (busy: boolean) => void;
  onToolChange?: (id: string) => void;
  selectedTool?: string;
  disabled: boolean;
  allowedTools?: readonly string[];
  emptyMessage?: string;
  verticalLayout?: string;
  actionProgress?: WorkspaceJob;
  navigation?: {
    container: HTMLElement | null;
    groups: readonly { label: string; ids: readonly string[] }[];
    label: string;
    onActivate?: () => void;
  };
}) {
  const revision = session?.revision;
  const vertical = useVerticalTools(verticalLayout);
  const tools = registry.list();
  const [localTool, setActiveId] = useState(tools[0]?.id);
  const selectedId = selectedTool ?? localTool;
  const activeId = allowedTools && !allowedTools.includes(selectedId) ? allowedTools[0] : selectedId;
  const [draft, setDraft] = useState<{ revision: object; options: Readonly<Record<string, unknown>> }>();
  const activeJob = useRef<AbortController>(null);
  const [progress, setProgress] = useState<ToolProgress>();
  const [status, setStatus] = useState<{ message: string; error?: boolean }>();
  useEffect(() => {
    setProgress(undefined);
    setStatus(undefined);
    return () => {
      if (activeJob.current) {
        activeJob.current.abort();
        activeJob.current = null;
        onBusyChange?.(false);
      }
    };
  }, [onBusyChange, revision]);
  const drafts = draft && draft.revision === revision ? draft.options : {};
  if (!activeId) return null;
  const tool = registry.get(activeId);
  const options = drafts[activeId] ?? session?.initialOptions[activeId] ?? tool.defaultOptions;

  function cancelPreparation() {
    activeJob.current?.abort();
    activeJob.current = null;
    onBusyChange?.(false);
    setProgress(undefined);
    setStatus({ message: 'Edit canceled.' });
  }

  const currentProgress = progress ?
    { update: progress, label: 'Tool progress', cancelLabel: 'Cancel edit', cancel: cancelPreparation } : actionProgress;
  const busy = Boolean(currentProgress);
  const longOperation = session && tool.mayTakeAMinute?.(options, session.context);
  const applyDisabled = !session || disabled || busy || Boolean(tool.getApplyError?.(options, session.context));
  async function submit(input: unknown) {
    if (!session || disabled || busy || activeJob.current || tool.getApplyError?.(input, session.context)) return;
    const controller = new AbortController();
    try {
      let value = tool.parseOptions(input);
      setStatus(undefined);
      if (tool.prepareOptions) {
        activeJob.current = controller;
        onBusyChange?.(true);
        setProgress({ message: 'Preparing edit', step: 1, totalSteps: 3 });
        value = await tool.prepareOptions(value, session.context, controller.signal, update => {
          if (activeJob.current !== controller || controller.signal.aborted) return;
          setProgress(update);
        });
      }
      if (!controller.signal.aborted) session.onApply({ toolId: tool.id, options: tool.parseOptions(value) });
    } catch (error) {
      if (!controller.signal.aborted) setStatus({ message: processingMessage(error, 'This edit could not be applied. Try again.'), error: true });
    } finally {
      if (activeJob.current === controller) {
        activeJob.current = null;
        onBusyChange?.(false);
        setProgress(undefined);
      }
    }
  }

  const trigger = ({ id, name, icon: Icon }: typeof tool) => {
    const button = <TabsTrigger key={id} value={id} aria-label={navigation ? name : undefined}
      onClick={navigation?.onActivate}
      onKeyDown={event => { if (event.key === ' ' || event.key === 'Enter') navigation?.onActivate?.(); }}
      disabled={!session || disabled || busy || Boolean(allowedTools && !allowedTools.includes(id))}>
      <Icon aria-hidden /> {navigation ? <span>{name}</span> : name}
    </TabsTrigger>;
    return navigation ? <Tooltip key={id}>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side={vertical ? 'right' : 'bottom'}>{name}</TooltipContent>
    </Tooltip> : button;
  };
  const list = <TabsList className="tool-bar" aria-label={navigation?.label ?? 'Available tools'}
    {...(!vertical && (!session || disabled || busy) ? { tabIndex: 0 } : {})}>
    {navigation ? navigation.groups.map(({ label, ids }) => <div className="tool-group" role="presentation" key={label}>
      <span aria-hidden>{label}</span>{ids.map(id => trigger(registry.get(id)))}
    </div>) : tools.map(trigger)}
  </TabsList>;

  return (
    <Tabs className="tool-panel" value={activeId} activationMode="manual" orientation={vertical ? 'vertical' : 'horizontal'}
      onValueChange={id => { setActiveId(id); setStatus(undefined); onToolChange?.(id); }}>
      {navigation ? navigation.container && createPortal(list, navigation.container) : list}
      <TabsContent value={activeId}>
        {(navigation || session && tool.description) && <div className="tool-description">
          <h3>{navigation && <tool.icon aria-hidden />}{tool.name}</h3>{tool.description && <p>{tool.description}</p>}
        </div>}
        {!session ? <p className="section-note">{emptyMessage}</p> : <form onSubmit={(event) => {
          event.preventDefault();
          if (tool.actionLabel !== false) void submit(options);
        }}>
          <fieldset className="tool-controls" disabled={disabled || busy} data-applying={busy}>
            <Suspense fallback={<p role="status">Opening tool…</p>}>
              <tool.OptionsPanel
                value={options}
                context={session.context}
                onChange={(value) => setDraft({ revision: session.revision, options: { ...drafts, [activeId]: value } })}
                onApply={(value) => { void submit(value); }}
              />
            </Suspense>
          </fieldset>
          {longOperation && !busy && !applyDisabled && (
            <div className="tool-feedback"><Notice announce={false}>This may take a minute on this device.</Notice></div>
          )}
          {!currentProgress && tool.actionLabel !== false && (
            <Button className="apply" variant={navigation ? 'outline' : 'default'} type="submit" aria-disabled={applyDisabled}>{tool.actionLabel ?? `Apply ${tool.name.toLowerCase()}`}</Button>
          )}
          {currentProgress && <div className="tool-feedback"><InlineWorkspaceProgress job={currentProgress} /></div>}
          {status && <div className="tool-feedback"><Notice variant={status.error ? 'error' : 'info'}
            onDismiss={() => setStatus(undefined)}>{status.message}</Notice></div>}
        </form>}
      </TabsContent>
    </Tabs>
  );
}
