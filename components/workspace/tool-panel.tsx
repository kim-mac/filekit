import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { isMobileDevice } from '../../lib/core/device';
import { processingMessage } from '../../lib/core/processing-error';
import { isEngineLoadError } from '../../lib/core/engine-loader.mjs';
import type { EditCommand, ToolProgress } from '../../lib/core/contracts';
import type { CategoryRegistry } from '../../lib/core/registry';
import { Button } from '../ui/button';
import { ControlHint, DisabledOptions } from '../ui/control-hint';
import { Notice } from '../ui/notice';
import { ScrollArea } from '../ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { ToolPanelFooter } from './tool-panel-action';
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
  verticalLayout = desktopTools, navigation, inlineToolList, actionProgress, defaults, feedback, optionsRef,
}: {
  registry: CategoryRegistry<State, Context>;
  emptyContext: Context;
  defaults?: Readonly<Record<string, unknown>>;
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
  feedback?: ReactNode;
  optionsRef?: Ref<HTMLDivElement>;
  inlineToolList?: { id: string; collapsed: boolean };
  navigation?: {
    container: HTMLElement | null;
    groups: readonly { label: string; ids: readonly string[] }[];
    label: string;
    onActivate?: () => void;
  };
}) {
  const revision = session?.revision;
  const vertical = useDesktopToolsLayout(verticalLayout);
  const docked = useDesktopToolsLayout(desktopTools);
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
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
  const apply = !currentProgress && tool.actionLabel !== false && (
    <Button className="apply" variant={navigation ? 'outline' : 'default'} type="submit" disabledReason={applyReason}>{tool.actionLabel ?? `Apply ${tool.name.toLowerCase()}`}</Button>
  );
  const progressFeedback = currentProgress && <div className="tool-feedback"><InlineWorkspaceProgress job={currentProgress} /></div>;
  const statusFeedback = status && <div className="tool-feedback"><Notice variant={status.error ? 'error' : 'info'}
    onDismiss={() => setStatus(undefined)} onRetry={busy ? undefined : status.retry}>{status.message}</Notice></div>;

  return (
    <Tabs className="tool-panel" data-docked={docked || undefined} value={activeId} activationMode="manual" orientation={vertical ? 'vertical' : 'horizontal'}
      onValueChange={id => { setActiveId(id); setStatus(undefined); onToolChange?.(id); }}>
      {navigation ? navigation.container && createPortal(list, navigation.container) : inlineToolList ?
        <div className="tool-navigation" data-collapsed={inlineToolList.collapsed}>{list}</div> : list}
      <TabsContent value={activeId}>
        {(docked || navigation || tool.description) && <div className="tool-description">
          <h3>{navigation && <tool.icon aria-hidden />}{tool.name}</h3>{!docked && tool.description && <p>{tool.description}</p>}
        </div>}
        <form key={activeId} className="tool-form" data-applying={busy} onSubmit={(event) => {
          event.preventDefault();
          if (tool.actionLabel !== false) void submit(options);
        }}>
          <ScrollArea className="tool-options" viewport={{ ref: optionsRef }}>
            {docked && tool.description && <p className="tool-introduction">{tool.description}</p>}
            {!session && <p className="section-note tool-empty-hint">{emptyHint}</p>}
            <fieldset className="tool-controls">
              <DisabledOptions reason={controlsReason}>
                <Suspense fallback={<p role="status">Opening tool…</p>}>
                  <ToolPanelFooter.Provider value={docked ? footer : null}>
                    <tool.OptionsPanel
                      key={session ? 'loaded' : 'empty'}
                      value={options}
                      context={session?.context ?? emptyContext}
                      onChange={(value) => {
                        if (session && !controlsReason) setDraft({ revision: session.revision, options: { ...drafts, [activeId]: value } });
                      }}
                      onApply={(value) => { void submit(value); }}
                    />
                  </ToolPanelFooter.Provider>
                </Suspense>
              </DisabledOptions>
            </fieldset>
            {longOperation && !busy && !applyReason && (
              <div className="tool-feedback"><Notice announce={false}>This may take a minute on this device.</Notice></div>
            )}
            {docked && <>{statusFeedback}{feedback}</>}
          </ScrollArea>
          <div className="tool-panel-footer" ref={setFooter}>{apply}{progressFeedback}</div>
          {!docked && <>{statusFeedback}{feedback}</>}
        </form>
      </TabsContent>
    </Tabs>
  );
}
