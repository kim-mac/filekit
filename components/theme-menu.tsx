'use client';

import { ScrollArea } from './ui/scroll-area';
import { Check, Monitor, Moon, Sun, SunMoon } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { useSyncExternalStore } from 'react';
import { getTheme, setTheme, subscribeToTheme, type Theme } from '../lib/theme-preference';
import { ControlHint } from './ui/control-hint';

const choices = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
] as const;

export function ThemeMenu() {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, (): Theme => 'system');

  return <DropdownMenu.Root modal={false}>
    <ControlHint text="Theme" side="bottom">
      <DropdownMenu.Trigger className="site-action site-theme" aria-label="Theme">
        <SunMoon size={17} aria-hidden />
      </DropdownMenu.Trigger>
    </ControlHint>
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="category-menu theme-menu" align="end" sideOffset={8}>
        <ScrollArea className="menu-scroll-area">
          <DropdownMenu.RadioGroup value={theme}>
            {choices.map(({ value, label, icon: Icon }) => (
              <DropdownMenu.RadioItem key={value} value={value} onSelect={() => setTheme(value)}>
                <Icon size={17} aria-hidden />{label}
                <DropdownMenu.ItemIndicator className="theme-menu-indicator"><Check size={16} aria-hidden /></DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </ScrollArea>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
