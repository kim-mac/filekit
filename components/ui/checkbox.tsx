'use client';

import type { ComponentProps } from 'react';
import { OptionInput } from './control-hint';

export function Checkbox(props: Omit<ComponentProps<'input'>, 'type'>) {
  return <OptionInput {...props} type="checkbox" data-slot="checkbox" />;
}
