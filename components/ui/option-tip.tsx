'use client';

import { Info } from 'lucide-react';
import { Popover } from 'radix-ui';
import { cloneElement, useEffect, useId, useRef, useState, type ComponentProps, type ReactElement } from 'react';
import { DisabledOptions, NativeOption, useDisabledReason } from './control-hint';
import { Checkbox } from './checkbox';

export type OptionTipText = readonly [label: string, explanation: string];

export function OptionTip({ tip: [label, explanation], descriptionId }: {
  tip: OptionTipText; descriptionId?: string;
}) {
  const reason = useDisabledReason();
  return <ButtonHint explanation={reason ? `${explanation} ${reason}` : explanation} descriptionId={descriptionId}>
    <button type="button" className="option-tip-button" aria-label={`About ${label}`}>
      <Info size={14} aria-hidden />
    </button>
  </ButtonHint>;
}

export function ButtonHint({ children, explanation, descriptionId }: {
  children: ReactElement<ComponentProps<'button'>>;
  explanation: string;
  descriptionId?: string;
}) {
  const generatedId = useId();
  const id = descriptionId ?? generatedId;
  const trigger = useRef<HTMLButtonElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [mode, setMode] = useState<'hover' | 'focus' | 'pinned'>();
  const open = mode !== undefined;

  function cancelLeave() {
    clearTimeout(leaveTimer.current);
  }

  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  function leaveSoon() {
    cancelLeave();
    // Allow the pointer to cross the gap from the icon to the text.
    leaveTimer.current = setTimeout(() => {
      setMode(current => current === 'hover' ? undefined : current);
    }, 200);
  }

  return <Popover.Root open={open} onOpenChange={next => {
    if (!next) {
      cancelLeave();
      setMode(undefined);
    }
  }}>
    {/* Keep the same description available before focus and after dismissal. */}
    {!open && <span id={id} hidden>{explanation}</span>}
    <Popover.Anchor asChild>
      {cloneElement(children, {
        ref: trigger,
        'aria-describedby': id,
        onPointerEnter: event => {
          if (event.pointerType !== 'mouse') return;
          cancelLeave();
          setMode(current => current ?? 'hover');
        },
        onPointerLeave: event => { if (event.pointerType === 'mouse') leaveSoon(); },
        onFocus: event => {
          if (event.currentTarget.matches(':focus-visible')) setMode(current => current === 'pinned' ? current : 'focus');
        },
        onBlur: () => setMode(current => current === 'focus' ? undefined : current),
        onClick: () => {
          cancelLeave();
          setMode(current => current === 'pinned' ? undefined : 'pinned');
        },
      })}
    </Popover.Anchor>
    <Popover.Portal>
      <Popover.Content id={id} className="option-tip-content" data-option-tip-open role="tooltip" tabIndex={undefined}
        sideOffset={4} align="start" collisionPadding={12}
        onOpenAutoFocus={event => event.preventDefault()}
        onCloseAutoFocus={event => event.preventDefault()}
        onInteractOutside={event => {
          if (event.target instanceof Node && trigger.current?.contains(event.target)) event.preventDefault();
        }}
        onPointerEnter={cancelLeave} onPointerLeave={leaveSoon}>
        {explanation}
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}

export function OptionLabel({ tip, htmlFor, id, descriptionId }: {
  tip: OptionTipText; htmlFor?: string; id?: string; descriptionId?: string;
}) {
  return <span className="option-label">
    {htmlFor ? <label htmlFor={htmlFor} id={id}>{tip[0]}</label> : <span id={id}>{tip[0]}</span>}
    <OptionTip tip={tip} descriptionId={descriptionId} />
  </span>;
}

export function OptionField({ tip, hint, className = 'field', children, disabledReason }: {
  tip: OptionTipText; hint?: string; className?: string; children: ReactElement<{ id?: string }>; disabledReason?: string;
}) {
  const generatedId = useId();
  const id = children.props.id ?? generatedId;
  const control = cloneElement(children, { id });
  return <DisabledOptions reason={disabledReason}><div className={className}>
    <OptionLabel tip={tip} htmlFor={id} />
    {typeof children.type === 'string' ? <NativeOption>{control}</NativeOption> : control}
    {hint && <p className="section-note">{hint}</p>}
  </div></DisabledOptions>;
}

export function OptionCheckbox({ tip, className, disabledReason, ...props }: Omit<ComponentProps<'input'>, 'type'> & {
  tip: OptionTipText; disabledReason?: string;
}) {
  return <DisabledOptions reason={disabledReason}><span className="option-checkbox">
    <label className={className}><Checkbox {...props} /> {tip[0]}</label>
    <OptionTip tip={tip} />
  </span></DisabledOptions>;
}
