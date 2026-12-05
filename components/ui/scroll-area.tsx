'use client';

import { ScrollArea as Primitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import './scroll-area.css';

type ViewportProps = Omit<ComponentProps<typeof Primitive.Viewport>, 'children'>;

export function ScrollArea({ children, className, viewport, direction = 'vertical', ...props }:
  ComponentProps<typeof Primitive.Root> & { viewport?: ViewportProps; direction?: 'vertical' | 'horizontal' | 'both' }) {
  return <Primitive.Root type="auto" data-slot="scroll-area" data-scroll-direction={direction} className={className} {...props}>
    <Primitive.Viewport data-slot="scroll-area-viewport" {...viewport} className={viewport?.className}>
      {children}
    </Primitive.Viewport>
    {direction !== 'horizontal' && <ScrollBar orientation="vertical" />}
    {direction !== 'vertical' && <ScrollBar orientation="horizontal" />}
    <Primitive.Corner />
  </Primitive.Root>;
}

function ScrollBar({ orientation }: { orientation: 'vertical' | 'horizontal' }) {
  return <Primitive.Scrollbar data-slot="scroll-area-scrollbar" orientation={orientation}>
    <Primitive.Thumb data-slot="scroll-area-thumb" />
  </Primitive.Scrollbar>;
}
