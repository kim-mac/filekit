'use client';

import { Children, isValidElement, useId, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { Select as SelectPrimitive } from 'radix-ui';
import { ControlHint, useDisabledReason } from './control-hint';

type OptionProps = { value: string | number; children: ReactNode; disabled?: boolean };
const encode = (value: string | number) => ':' + value;

function labelText(children: ReactNode) {
  return Children.toArray(children).map(child => typeof child === 'string' || typeof child === 'number' ? child : '').join('');
}

// Radix moves focus into the menu and hides the other page regions from
// assistive technology. Inert also removes their controls from the tab order.
function isolateMenu(node: HTMLDivElement | null) {
  if (!node) return;
  const isolated: HTMLElement[] = [];
  for (let branch: HTMLElement = node; branch !== node.ownerDocument.body && branch.parentElement; branch = branch.parentElement) {
    for (const sibling of branch.parentElement.children) {
      if (sibling === branch || !(sibling instanceof HTMLElement) || sibling.inert) continue;
      sibling.inert = true;
      isolated.push(sibling);
    }
  }
  return () => {
    for (const sibling of isolated) sibling.inert = false;
  };
}

export function SelectOption({ value, children, disabled }: OptionProps) {
  const label = labelText(children);
  return <SelectPrimitive.Item className="select-option" value={encode(value)} disabled={disabled}
    data-select-value={String(value)} textValue={label} title={label}>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator className="select-check"><Check size={16} aria-hidden /></SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>;
}

type SelectProps = Omit<ComponentProps<typeof SelectPrimitive.Trigger>, 'value' | 'children'> & {
  value: string | number;
  onValueChange: (value: string) => void;
  children: ReactNode;
};

export function Select({ id, value, onValueChange, children, disabled, ...props }: SelectProps) {
  const reason = useDisabledReason();
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const [portal, setPortal] = useState<HTMLElement>();
  const selected = Children.toArray(children).find(child =>
    isValidElement<OptionProps>(child) && String(child.props.value) === String(value));
  const label = isValidElement<OptionProps>(selected) ? labelText(selected.props.children) : undefined;
  const trigger = <SelectPrimitive.Trigger {...props} id={triggerId} type="button" data-slot="select-trigger"
    data-select-value={String(value)} disabled={!reason && disabled} aria-disabled={reason ? true : undefined}
    title={label} onPointerDown={reason ? event => {
      event.preventDefault();
      event.currentTarget.focus();
    } : props.onPointerDown} onKeyDown={reason ? event => {
      if (event.key !== 'Tab' && event.key !== 'Escape') event.preventDefault();
    } : props.onKeyDown}>
    <SelectPrimitive.Value />
    <SelectPrimitive.Icon asChild><ChevronDown size={16} aria-hidden /></SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>;
  return <span className="select-field">
    <SelectPrimitive.Root value={encode(value)} onValueChange={next => onValueChange(next.slice(1))}
      onOpenChange={open => {
        if (open) setPortal(document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : undefined);
      }}
      {...(reason ? { open: false } : { disabled })}>
      {reason ? <ControlHint text={reason}>{trigger}</ControlHint> : trigger}
      <SelectPrimitive.Portal container={portal}>
        <SelectPrimitive.Content ref={isolateMenu} className="select-menu" position="popper" align="start" sideOffset={4} collisionPadding={8}
          aria-label={props['aria-label']} aria-labelledby={props['aria-labelledby'] ?? (props['aria-label'] ? undefined : triggerId)}>
          <SelectPrimitive.ScrollUpButton className="select-scroll"><ChevronUp size={16} aria-hidden /></SelectPrimitive.ScrollUpButton>
          <SelectPrimitive.Viewport className="select-viewport">{children}</SelectPrimitive.Viewport>
          <SelectPrimitive.ScrollDownButton className="select-scroll"><ChevronDown size={16} aria-hidden /></SelectPrimitive.ScrollDownButton>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  </span>;
}
