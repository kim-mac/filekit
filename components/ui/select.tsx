import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';
import { NativeOption } from './control-hint';

export function Select(props: ComponentProps<'select'>) {
  return (
    <span className="select-field">
      <NativeOption><select data-slot="select-trigger" {...props} /></NativeOption>
      <ChevronDown size={16} aria-hidden />
    </span>
  );
}
