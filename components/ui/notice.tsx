import { CircleAlert, Info, TriangleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { updatedMessage } from '../../lib/core/engine-loader.mjs';
import { Button } from './button';
import { RecoveryAction } from './recovery-action';

const icons = { info: Info, warning: TriangleAlert, error: CircleAlert };

export function Notice({ variant = 'info', children, onDismiss, onRetry, announce = true }: {
  variant?: keyof typeof icons;
  children: ReactNode;
  onDismiss?: () => void;
  onRetry?: () => void;
  announce?: boolean;
}) {
  const Icon = icons[variant];
  const message = <div role={announce ? variant === 'error' ? 'alert' : 'status' : undefined}>{children}</div>;
  return (
    <div className="notice" data-variant={variant}>
      <Icon size={16} aria-hidden />
      {variant === 'error' && typeof children === 'string' && (onRetry || children === updatedMessage)
        ? <div>{message}<RecoveryAction message={children} onRetry={onRetry} /></div>
        : message}
      {onDismiss && (
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Dismiss notice" title="Dismiss notice" onClick={onDismiss}>
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}
