'use client';

import { useEffect } from 'react';

export function TouchFeedback() {
  useEffect(() => {
    let pressed: Element | undefined;
    let pointerId: number | undefined;

    function clear() {
      pressed?.removeAttribute('data-touch-pressed');
      pressed = undefined;
      pointerId = undefined;
    }

    function start(event: PointerEvent) {
      if (event.pointerType !== 'touch' || !event.isPrimary || !(event.target instanceof Element)) return;
      clear();
      pressed = event.target;
      pointerId = event.pointerId;
      pressed.setAttribute('data-touch-pressed', '');
    }

    function end(event: PointerEvent) {
      if (event.pointerId === pointerId) clear();
    }

    const options = { capture: true, passive: true };
    document.addEventListener('pointerdown', start, options);
    document.addEventListener('pointerup', end, options);
    document.addEventListener('pointercancel', end, options);
    window.addEventListener('blur', clear);
    return () => {
      clear();
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('pointerup', end, true);
      document.removeEventListener('pointercancel', end, true);
      window.removeEventListener('blur', clear);
    };
  }, []);
  return null;
}
