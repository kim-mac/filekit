import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { isMobileDevice } from '../../lib/core/device';
import { processingMessage } from '../../lib/core/processing-error';
import { isEngineLoadError } from '../../lib/core/engine-loader.mjs';
import type { EditCommand, ToolProgress } from '../../lib/core/contracts';
import type { CategoryRegistry } from '../../lib/core/registry';
import { Button } from '../ui/button';
import { ControlHint, DisabledOptions } from '../ui/control-hint';
import { Notice } from '../ui/notice';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { InlineWorkspaceProgress, type WorkspaceJob } from './workspace-progress';

const desktopTools = '(min-width: 840px) and (not (any-pointer: coarse))';

export function useDesktopToolsLayout(query: string) {
  const subscribe = useCallback((update: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return useSyncExternalStore(subscribe, () => !isMobileDevice() && window.matchMedia(query).matches, () => false);
}

export function ToolPanel<State, Context>({
  registry, session, emptyContext, onBusyChange, onToolChange, onToolActivate, selectedTool, disabled, allowedTools, addFileHint = 'Add an image',
  verticalLayout = desktopTools, navigation, inlineToolList, actionProgress, defaults, resettableTool, tabPanel,
}: {
  registry: CategoryRegistry<State, Context>;
  emptyContext: Context;
  defaults?: Readonly<Record<string, unknown>>;
  resettableTool?: string;
  session?: {
    context: Context;
    initialOptions: Readonly<Record<string, unknown>>;
    revision: object;
    onApply: (command: EditCommand) => void;
  };
  onBusyChange?: (busy: boolean) => void;
  onToolChange?: (id: string) => void;
  onToolActivate?: (id: string) => void;
  selectedTool?: string;
  disabled: boolean;
  allowedTools?: readonly string[];
  addFileHint?: string;
  verticalLayout?: string;
  actionProgress?: WorkspaceJob;
  inlineToolList?: { id: string; collapsed: boolean; toggle: ReactNode };
  tabPanel?: { id: string; labelledBy: string };
  navigation?: {
    container: HTMLElement | null;
    groups: readonly { label: string; ids: readonly string[] }[];
    label: string;
    onActivate?: () => void;
  };
}) {
  const revision = session?.revision;
  const vertical = useDesktopToolsLayout(verticalLayout);
  const tools = registry.list();
  const [localTool, setActiveId] = useState(tools[0]?.id);
  const selectedId = selectedTool ?? localTool;
  const activeId = allowedTools && !allowedTools.includes(selectedId) ? allowedTools[0] : selectedId;
  const [draft, setDraft] = useState<{ revision: object; options: Readonly<Record<string, unknown>> }>();
  const activeJob = useRef<AbortController>(null);
  const [progress, setProgress] = useState<ToolProgress>();
  const [status, setStatus] = useState<{ message: string; error?: boolean; retry?: () => void }>();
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
  const options = drafts[activeId] ?? session?.initialOptions[activeId] ?? defaults?.[activeId] ?? tool.defaultOptions;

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
  const emptyHint = `${addFileHint} to use ${tool.name}.`;
  const controlsReason = !session ? emptyHint : disabled || busy ? 'Wait for the current operation to finish.' : undefined;
  const applyReason = controlsReason ?? (session && tool.getApplyError?.(options, session.context));
  const resettable = activeId === resettableTool;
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
      if (!controller.signal.aborted) setStatus({
        message: processingMessage(error, 'This edit could not be applied. Try again.'), error: true,
        retry: isEngineLoadError(error) ? () => void submit(input) : undefined,
      });
    } finally {
      if (activeJob.current === controller) {
        activeJob.current = null;
        onBusyChange?.(false);
        setProgress(undefined);
      }
    }
  }

  const trigger = ({ id, name, icon: Icon }: typeof tool) => {
    const activate = () => { onToolActivate?.(id); navigation?.onActivate?.(); };
    const button = <TabsTrigger key={id} value={id} aria-label={navigation || inlineToolList ? name : undefined}
      onClick={activate}
      onKeyDown={event => { if (event.key === ' ' || event.key === 'Enter') activate(); }}
      disabled={Boolean(session && disabled) || busy || Boolean(allowedTools && !allowedTools.includes(id))}>
      <Icon aria-hidden /> {navigation || inlineToolList ? <span hidden={inlineToolList?.collapsed}>{name}</span> : name}
    </TabsTrigger>;
    return navigation || inlineToolList ? <ControlHint key={id} side={vertical ? 'right' : 'bottom'} text={name}
      enabled={Boolean(navigation || inlineToolList?.collapsed)}>{button}</ControlHint> : button;
  };
  const list = <TabsList id={inlineToolList?.id} className="tool-bar" aria-label={navigation?.label ?? 'Available tools'}
    {...(!vertical && (session && disabled || busy) ? { tabIndex: 0 } : {})}>
    {navigation ? navigation.groups.map(({ label, ids }) => <div className="tool-group" role="presentation" key={label}>
      <span aria-hidden>{label}</span>{ids.map(id => trigger(registry.get(id)))}
    </div>) : tools.map(trigger)}
  </TabsList>;

  return (
    <Tabs className="tool-panel" value={activeId} activationMode="manual" orientation={vertical ? 'vertical' : 'horizontal'}
      {...(tabPanel && { id: tabPanel.id, role: 'tabpanel', 'aria-labelledby': tabPanel.labelledBy })}
      onValueChange={id => { setActiveId(id); setStatus(undefined); onToolChange?.(id); }}>
      {navigation ? navigation.container && createPortal(list, navigation.container) : inlineToolList ?
        <div className="tool-navigation" data-collapsed={inlineToolList.collapsed}>{inlineToolList.toggle}{list}</div> : list}
      <TabsContent value={activeId}>
        {(navigation || tool.description) && (resettable
          ? <div className="tool-description flex items-start justify-between gap-2">
            <div><h3>{tool.name}</h3>{tool.description && <p>{tool.description}</p>}</div>
            <Button className="h-11" variant="ghost" type="button" disabledReason={controlsReason} onClick={() => {
              if (session) setDraft({ revision: session.revision, options: { ...drafts, [activeId]: tool.defaultOptions } });
            }}>Reset</Button>
          </div>
          : <div className="tool-description">
            <h3>{navigation && <tool.icon aria-hidden />}{tool.name}</h3>{tool.description && <p>{tool.description}</p>}
          </div>)}
        {!session && <p className="section-note tool-empty-hint">{emptyHint}</p>}
        <form onSubmit={(event) => {
          event.preventDefault();
          if (tool.actionLabel !== false) void submit(options);
        }}>
          <fieldset className="tool-controls" data-applying={busy}>
            <DisabledOptions reason={controlsReason}>
              <Suspense fallback={<p role="status">Opening tool…</p>}>
                <tool.OptionsPanel
                  key={session ? 'loaded' : 'empty'}
                  value={options}
                  context={session?.context ?? emptyContext}
                  onChange={(value) => {
                    if (session && !controlsReason) setDraft({ revision: session.revision, options: { ...drafts, [activeId]: value } });
                  }}
                  onApply={(value) => { void submit(value); }}
                />
              </Suspense>
            </DisabledOptions>
          </fieldset>
          {longOperation && !busy && !applyReason && (
            <div className="tool-feedback"><Notice announce={false}>This may take a minute on this device.</Notice></div>
          )}
          {!currentProgress && tool.actionLabel !== false && (
            <Button className="apply" variant={navigation ? 'outline' : 'default'} type="submit" disabledReason={applyReason}>{tool.actionLabel ?? `Apply ${tool.name.toLowerCase()}`}</Button>
          )}
          {currentProgress && <div className="tool-feedback"><InlineWorkspaceProgress job={currentProgress} /></div>}
          {status && <div className="tool-feedback"><Notice variant={status.error ? 'error' : 'info'}
            onDismiss={() => setStatus(undefined)} onRetry={busy ? undefined : status.retry}>{status.message}</Notice></div>}
        </form>
      </TabsContent>
    </Tabs>
  );
}
