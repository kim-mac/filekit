'use client';

import { Children, isValidElement, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { ScrollArea as ScrollAreaPrimitive, Select as SelectPrimitive } from 'radix-ui';
import { ControlHint, useDisabledReason } from './control-hint';
import { ScrollArea } from './scroll-area';

type OptionProps = { value: string | number; children: ReactNode; disabled?: boolean; label?: string };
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

export function SelectOption({ value, children, disabled, label = labelText(children) }: OptionProps) {
  return <SelectPrimitive.Item className="select-option" value={encode(value)} disabled={disabled}
    data-select-value={String(value)} textValue={label} title={label}>
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator className="select-check"><Check size={16} aria-hidden /></SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>;
}

export function SelectGroup({ label, children }: { label: string; children: ReactNode }) {
  return <SelectPrimitive.Group>
    <SelectPrimitive.Label className="select-group-label">{label}</SelectPrimitive.Label>
    {children}
  </SelectPrimitive.Group>;
}

function selectedOption(children: ReactNode, value: string | number): OptionProps | undefined {
  for (const child of Children.toArray(children)) {
    if (!isValidElement<OptionProps>(child)) continue;
    if (child.type === SelectOption && String(child.props.value) === String(value)) return child.props;
    if (child.type === SelectGroup) {
      const option = selectedOption(child.props.children, value);
      if (option) return option;
    }
  }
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
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const anchor = triggerRef.current;
    if (!open || !anchor) return;
    // Preview and tool controls can finish loading while the modal menu is open.
    // Keep its anchor reachable when that reflow pushes the entire trigger offscreen.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && anchor.getClientRects().length) {
        anchor.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [open]);
  const selected = selectedOption(children, value);
  const label = selected?.label ?? (selected && labelText(selected.children));
  const trigger = <SelectPrimitive.Trigger {...props} ref={triggerRef} id={triggerId} type="button" data-slot="select-trigger"
    data-select-value={String(value)} disabled={!reason && disabled} aria-disabled={reason ? true : undefined}
    title={label} onPointerDown={reason ? event => {
      event.preventDefault();
      event.currentTarget.focus();
    } : props.onPointerDown} onKeyDown={reason ? event => {
      if (event.key !== 'Tab' && event.key !== 'Escape') event.preventDefault();
    } : props.onKeyDown}>
    <SelectPrimitive.Value>{selected?.label}</SelectPrimitive.Value>
    <SelectPrimitive.Icon asChild><ChevronDown size={16} aria-hidden /></SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>;
  return <span className="select-field" data-slot="select">
    <SelectPrimitive.Root value={encode(value)} onValueChange={next => onValueChange(next.slice(1))}
      onOpenChange={open => {
        setOpen(open);
        if (open) setPortal(document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : undefined);
      }}
      {...(reason ? { open: false } : { disabled })}>
      {reason ? <ControlHint text={reason}>{trigger}</ControlHint> : trigger}
      <SelectPrimitive.Portal container={portal}>
        <SelectPrimitive.Content ref={isolateMenu} className="select-menu" position="popper" align="start" sideOffset={4} collisionPadding={8}
          aria-label={props['aria-label']} aria-labelledby={props['aria-labelledby'] ?? (props['aria-label'] ? undefined : triggerId)}>
          <ScrollArea className="select-scroll-area" viewport={{ asChild: true, disableImplicitContentElement: true }}>
            <SelectPrimitive.Viewport>
              <ScrollAreaPrimitive.Content className="select-viewport">{children}</ScrollAreaPrimitive.Content>
            </SelectPrimitive.Viewport>
          </ScrollArea>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  </span>;
}
