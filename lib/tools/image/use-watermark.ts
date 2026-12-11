import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultWatermark, type WatermarkOptions } from './watermark-options';
import { clearWatermarkSettings, loadWatermarkLogo, loadWatermarkSettings, saveWatermarkLogo, saveWatermarkSettings } from './watermark-storage';

export function useWatermark(active: boolean) {
  const [options, setOptions] = useState<WatermarkOptions>(defaultWatermark);
  const loaded = useRef(false);
  const logoChanged = useRef(false);
  useEffect(() => {
    if (!active || loaded.current) return;
    loaded.current = true;
    setOptions(loadWatermarkSettings());
    void loadWatermarkLogo().then(logo => {
      if (logo && !logoChanged.current) setOptions(current => ({ ...current, logo }));
    });
  }, [active]);

  const change = useCallback((next: WatermarkOptions, replaceLogo = false) => {
    if (replaceLogo) {
      logoChanged.current = true;
      void saveWatermarkLogo(next.logo);
    }
    setOptions(current => replaceLogo ? next : { ...next, logo: current.logo });
    saveWatermarkSettings(next);
  }, []);

  const reset = useCallback(() => {
    logoChanged.current = true;
    clearWatermarkSettings();
    void saveWatermarkLogo();
    setOptions(defaultWatermark());
  }, []);

  return { options, change, reset };
}
