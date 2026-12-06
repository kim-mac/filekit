'use client';

import { cloneElement, createContext, useContext, useState, type ComponentProps, type KeyboardEvent, type MouseEvent, type PointerEvent,
  type ReactElement, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip';

const DisabledReason = createContext<string | undefined>(undefined);

export function DisabledOptions({ reason, children }: { reason?: string; children: ReactNode }) {
  const inherited = useContext(DisabledReason);
  return <DisabledReason.Provider value={inherited ?? reason}>{children}</DisabledReason.Provider>;
}

export function useDisabledReason(reason?: string) {
  return useContext(DisabledReason) ?? reason;
}

export function EnabledOptions({ children }: { children: ReactNode }) {
  return <DisabledReason.Provider value={undefined}>{children}</DisabledReason.Provider>;
}

export function ControlHint({ text, children, side, enabled = true }: {
  text: string; children: ReactElement; side?: ComponentProps<typeof TooltipContent>['side']; enabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  return <Tooltip open={enabled && (open || keyboardFocus)} onOpenChange={setOpen}>
    <TooltipTrigger asChild
      onFocus={event => setKeyboardFocus(event.currentTarget.matches(':focus-visible'))}
      onBlur={() => setKeyboardFocus(false)} onPointerDown={() => setKeyboardFocus(false)}>
      {children}
    </TooltipTrigger>
    <TooltipContent side={side} sideOffset={4} onEscapeKeyDown={() => setKeyboardFocus(false)}
      onPointerDownOutside={() => setKeyboardFocus(false)}>{text}</TooltipContent>
  </Tooltip>;
}

type NativeControl = ComponentProps<'input'> | ComponentProps<'textarea'>;

export function NativeOption({ children }: { children: ReactElement<NativeControl> }) {
  const reason = useDisabledReason();
  if (!reason) return children;
  return <ControlHint text={reason}>
    {cloneElement(children, {
      disabled: undefined,
      'aria-disabled': true,
      required: undefined,
      readOnly: true,
      onBlur: undefined,
      onChange: undefined,
      onClick: (event: MouseEvent) => event.preventDefault(),
      onPointerDown: (event: PointerEvent<HTMLElement>) => { event.preventDefault(); event.currentTarget.focus(); },
      onKeyDown: (event: KeyboardEvent) => { if (event.key !== 'Tab' && event.key !== 'Escape') event.preventDefault(); },
    } as NativeControl)}
  </ControlHint>;
}

export function OptionInput(props: ComponentProps<'input'>) {
  return <NativeOption><input {...props} /></NativeOption>;
}
