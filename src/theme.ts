import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

// Convert a hex color string to rgba with a specified alpha
function hexToRgba(hex: string, alpha: number): string {
  hex = hex.replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map(char => char + char).join('');
  }
  const r = parseInt(hex.substring(0, 2), 16) || 0;
  const g = parseInt(hex.substring(2, 4), 16) || 0;
  const b = parseInt(hex.substring(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface HSL {
  h: number;
  s: number;
  l: number;
}

// Convert Hex to HSL
export function hexToHsl(hex: string): HSL {
  hex = hex.replace('#', '');
  if (hex.length === 3) {
    hex = hex.split('').map(char => char + char).join('');
  }
  const r = (parseInt(hex.substring(0, 2), 16) || 0) / 255;
  const g = (parseInt(hex.substring(2, 4), 16) || 0) / 255;
  const b = (parseInt(hex.substring(4, 6), 16) || 0) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

// Convert HSL back to Hex color string
function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;

  if (0 <= h && h < 60) {
    r = c; g = x; b = 0;
  } else if (60 <= h && h < 120) {
    r = x; g = c; b = 0;
  } else if (120 <= h && h < 180) {
    r = 0; g = c; b = x;
  } else if (180 <= h && h < 240) {
    r = 0; g = x; b = c;
  } else if (240 <= h && h < 300) {
    r = x; g = 0; b = c;
  } else if (300 <= h && h < 360) {
    r = c; g = 0; b = x;
  }

  const toHex = (val: number) => {
    const hexVal = Math.round((val + m) * 255).toString(16);
    return hexVal.length === 1 ? '0' + hexVal : hexVal;
  };

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Nook's Ember brand colors. Light surfaces get a deeper ember for contrast. */
export const EMBER = { ember: '#FF8A3D', glow: '#FFC56B', emberOnLight: '#D9600F', glowOnLight: '#B8740A' } as const;

function setBrandTokens(root: HTMLElement, isLight: boolean) {
  root.style.setProperty('--nook-ember', isLight ? EMBER.emberOnLight : EMBER.ember);
  root.style.setProperty('--nook-glow', isLight ? EMBER.glowOnLight : EMBER.glow);
  // Text drawn on an ember fill (primary buttons, active toggles).
  root.style.setProperty('--nook-on-ember', '#1A0D04');
}

// Every applyTheme call bumps this; a slow adaptive lookup that finishes after
// a newer call must not overwrite the newer theme.
let applyGeneration = 0;

export async function applyTheme(
  mode: string,
  customColor: string,
  opacity?: number,
  saturation?: number,
  brightness?: number
) {
  const root = document.documentElement;
  const generation = ++applyGeneration;

  if (opacity === undefined || opacity === null) {
    const cachedOpacity = localStorage.getItem('nook-theme-opacity');
    opacity = cachedOpacity !== null ? parseFloat(cachedOpacity) : 0.80;
  }

  if (saturation === undefined || saturation === null) {
    const cachedSaturation = localStorage.getItem('nook-theme-saturation');
    saturation = cachedSaturation !== null ? parseFloat(cachedSaturation) : 0.50;
  }

  if (brightness === undefined || brightness === null) {
    const cachedBrightness = localStorage.getItem('nook-theme-brightness');
    brightness = cachedBrightness !== null ? parseFloat(cachedBrightness) : 0.15;
  }

  const op = opacity;
  const opExpanded = Math.min(1.0, opacity + 0.12);

  if (mode === 'light') {
    root.style.setProperty('--nook-bg', `rgba(255, 255, 255, ${op})`);
    root.style.setProperty('--nook-bg-expanded', `rgba(245, 245, 247, ${opExpanded})`);
    root.style.setProperty('--nook-text', '#1C1915');
    root.style.setProperty('--nook-text-muted', 'rgba(28, 25, 21, 0.62)');
    root.style.setProperty('--nook-border', 'rgba(40, 24, 10, 0.12)');
    root.style.setProperty('--nook-group-bg', 'rgba(40, 24, 10, 0.045)');
    root.style.setProperty('--nook-accent', EMBER.emberOnLight);
    setBrandTokens(root, true);
    root.style.setProperty('--nook-scrollbar-thumb', 'rgba(0, 0, 0, 0.15)');
    root.classList.add('light-mode');
    root.classList.remove('dark-mode');
    root.classList.add('theme-light');
    root.classList.remove('theme-dark', 'theme-custom', 'theme-adaptive');
  } else if (mode === 'custom') {
    const hsl = hexToHsl(customColor);
    hsl.s = saturation * 100;
    hsl.l = brightness * 100;
    const finalBgColor = hslToHex(hsl.h, hsl.s, hsl.l);
    const isLight = brightness > 0.55;

    root.style.setProperty('--nook-bg', hexToRgba(finalBgColor, op));
    root.style.setProperty('--nook-bg-expanded', hexToRgba(finalBgColor, opExpanded));
    root.style.setProperty('--nook-text', isLight ? '#1c1c1e' : '#ffffff');
    root.style.setProperty('--nook-text-muted', isLight ? 'rgba(28, 28, 30, 0.65)' : 'rgba(255, 255, 255, 0.65)');
    root.style.setProperty('--nook-border', isLight ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.12)');
    root.style.setProperty('--nook-group-bg', isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.04)');
    root.style.setProperty('--nook-accent', customColor);
    setBrandTokens(root, isLight);
    root.style.setProperty('--nook-scrollbar-thumb', isLight ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.15)');
    root.classList.add('theme-custom');
    root.classList.remove('theme-light', 'theme-dark', 'theme-adaptive');
    if (isLight) {
      root.classList.add('light-mode');
      root.classList.remove('dark-mode');
    } else {
      root.classList.add('dark-mode');
      root.classList.remove('light-mode');
    }
  } else if (mode === 'adaptive') {
    try {
      const accentHex = await invoke<string>('get_system_accent_color');
      if (generation !== applyGeneration) return; // a newer theme was applied meanwhile
      const hsl = hexToHsl(accentHex);
      hsl.s = saturation * 100;
      hsl.l = brightness * 100;
      const finalBgColor = hslToHex(hsl.h, hsl.s, hsl.l);
      const isLight = brightness > 0.55;

      root.style.setProperty('--nook-bg', hexToRgba(finalBgColor, op));
      root.style.setProperty('--nook-bg-expanded', hexToRgba(finalBgColor, opExpanded));
      root.style.setProperty('--nook-text', isLight ? '#1c1c1e' : '#ffffff');
      root.style.setProperty('--nook-text-muted', isLight ? 'rgba(28, 28, 30, 0.65)' : 'rgba(255, 255, 255, 0.65)');
      root.style.setProperty('--nook-border', isLight ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.12)');
      root.style.setProperty('--nook-group-bg', isLight ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.04)');
      root.style.setProperty('--nook-accent', accentHex);
      setBrandTokens(root, isLight);
      root.style.setProperty('--nook-scrollbar-thumb', isLight ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.15)');
      root.classList.add('theme-adaptive');
      root.classList.remove('theme-light', 'theme-dark', 'theme-custom');
      if (isLight) {
        root.classList.add('light-mode');
        root.classList.remove('dark-mode');
      } else {
        root.classList.add('dark-mode');
        root.classList.remove('light-mode');
      }
    } catch (e) {
      console.error("Failed to apply adaptive theme:", e);
      if (generation === applyGeneration) applyTheme('dark', customColor, op, saturation, brightness);
    }
  } else {
    // default/dark: Ember's warm near-black
    root.style.setProperty('--nook-bg', `rgba(11, 10, 9, ${op})`);
    root.style.setProperty('--nook-bg-expanded', `rgba(11, 10, 9, ${opExpanded})`);
    root.style.setProperty('--nook-text', '#F5F3EF');
    root.style.setProperty('--nook-text-muted', 'rgba(245, 243, 239, 0.6)');
    root.style.setProperty('--nook-border', 'rgba(255, 236, 214, 0.1)');
    root.style.setProperty('--nook-group-bg', 'rgba(255, 236, 214, 0.045)');
    root.style.setProperty('--nook-accent', EMBER.ember);
    setBrandTokens(root, false);
    root.style.setProperty('--nook-scrollbar-thumb', 'rgba(255, 255, 255, 0.1)');
    root.classList.add('dark-mode');
    root.classList.remove('light-mode');
    root.classList.add('theme-dark');
    root.classList.remove('theme-light', 'theme-custom', 'theme-adaptive');
  }
}

export function initTheme() {
  const syncMode = localStorage.getItem('nook-theme-mode') || 'dark';
  const syncColor = localStorage.getItem('nook-theme-color') || '#FF8A3D';
  const syncOpacityVal = localStorage.getItem('nook-theme-opacity');
  const syncOpacity = syncOpacityVal !== null ? parseFloat(syncOpacityVal) : 0.80;
  const syncSaturationVal = localStorage.getItem('nook-theme-saturation');
  const syncSaturation = syncSaturationVal !== null ? parseFloat(syncSaturationVal) : 0.50;
  const syncBrightnessVal = localStorage.getItem('nook-theme-brightness');
  const syncBrightness = syncBrightnessVal !== null ? parseFloat(syncBrightnessVal) : 0.15;

  // Fast synchronous draw using cached localStorage
  applyTheme(syncMode, syncColor, syncOpacity, syncSaturation, syncBrightness);

  // Sync settings.json in background to avoid flickers
  invoke<Record<string, any>>('load_settings').then((settings) => {
    const mode = settings['nook-theme-mode'] ? String(settings['nook-theme-mode']) : syncMode;
    const color = settings['nook-theme-color'] ? String(settings['nook-theme-color']) : syncColor;
    const opacityVal = settings['nook-theme-opacity'] ? parseFloat(String(settings['nook-theme-opacity'])) : syncOpacity;
    const saturationVal = settings['nook-theme-saturation'] ? parseFloat(String(settings['nook-theme-saturation'])) : syncSaturation;
    const brightnessVal = settings['nook-theme-brightness'] ? parseFloat(String(settings['nook-theme-brightness'])) : syncBrightness;

    if (
      mode !== syncMode ||
      color !== syncColor ||
      opacityVal !== syncOpacity ||
      saturationVal !== syncSaturation ||
      brightnessVal !== syncBrightness
    ) {
      localStorage.setItem('nook-theme-mode', mode);
      localStorage.setItem('nook-theme-color', color);
      localStorage.setItem('nook-theme-opacity', String(opacityVal));
      localStorage.setItem('nook-theme-saturation', String(saturationVal));
      localStorage.setItem('nook-theme-brightness', String(brightnessVal));
      applyTheme(mode, color, opacityVal, saturationVal, brightnessVal);
    }
  }).catch(console.error);

  // Helper: read all theme values from localStorage and apply
  const applyThemeFromStorage = () => {
    const mode = localStorage.getItem('nook-theme-mode') || 'dark';
    const color = localStorage.getItem('nook-theme-color') || '#FF8A3D';
    const opacity = parseFloat(localStorage.getItem('nook-theme-opacity') || '0.80');
    const saturation = parseFloat(localStorage.getItem('nook-theme-saturation') || '0.50');
    const brightness = parseFloat(localStorage.getItem('nook-theme-brightness') || '0.15');
    applyTheme(mode, color, opacity, saturation, brightness);
  };

  const nookThemeKeys = ['nook-theme-mode', 'nook-theme-color', 'nook-theme-opacity', 'nook-theme-saturation', 'nook-theme-brightness'];

  if (typeof window === 'undefined' || !(window as any).__TAURI_INTERNALS__) {
    return () => {};
  }

  // Listen to setting changes broadcasted from settings window
  // (localStorage sync is handled by saveAndLocal in Settings.tsx; we just apply the theme)
  const settingsPromise = listen<{ key: string; value: any }>('settings-changed', (event) => {
    const { key } = event.payload;
    if (nookThemeKeys.includes(key)) {
      applyThemeFromStorage();
    }
  });

  // Listen to system accent color updates in case of adaptive theme
  const accentPromise = listen<string>('system-accent-changed', (event) => {
    const currentMode = localStorage.getItem('nook-theme-mode') || 'dark';
    if (currentMode === 'adaptive') {
      const opacity = parseFloat(localStorage.getItem('nook-theme-opacity') || '0.80');
      const saturation = parseFloat(localStorage.getItem('nook-theme-saturation') || '0.50');
      const brightness = parseFloat(localStorage.getItem('nook-theme-brightness') || '0.15');
      applyTheme('adaptive', event.payload, opacity, saturation, brightness);
    }
  });

  // Listen to external edits (e.g. settings.json edited outside the app)
  // localStorage sync is handled by useSettingsSync hook; we just apply the theme
  const externalPromise = listen<{ key: string; value: any }>('settings-external-changed', (event) => {
    const { key } = event.payload;
    if (nookThemeKeys.includes(key)) {
      applyThemeFromStorage();
    }
  });

  return () => {
    settingsPromise.then(f => f());
    accentPromise.then(f => f());
    externalPromise.then(f => f());
  };
}
