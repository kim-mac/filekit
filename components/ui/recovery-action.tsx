import { useState } from 'react';
import { updatedMessage } from '../../lib/core/engine-loader.mjs';
import { reloadFileKit } from '../../lib/pwa/reload';
import { Button } from './button';

export function RecoveryAction({ message, onRetry, disabled }: {
  message: string;
  onRetry?: () => void;
  disabled?: boolean;
}) {
  const [reloading, setReloading] = useState(false);
  if (message === updatedMessage) {
    return <Button type="button" size="sm" variant="outline" disabled={reloading} onClick={() => {
      setReloading(true);
      void reloadFileKit({ checkForUpdate: true });
    }}>Reload</Button>;
  }
  return onRetry && <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onRetry}>Retry</Button>;
}
