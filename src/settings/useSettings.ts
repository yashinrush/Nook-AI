import { useState, useEffect, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen, emit } from "@tauri-apps/api/event";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import { getVersion } from "@tauri-apps/api/app";
import type { UpdateCheckResult } from "../updater";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { hexToHsl } from "../theme";
import { currentKey } from "../legacyKeys";
import type { WidgetConfig, MonitorInfo, MonitorMode } from "./types";

import {
  addCustomFolder,
  removeCustomFolder,
  toggleEnabledFolder,
  toggleHiddenDrive,
  DEFAULT_ENABLED_FOLDERS,
} from "../dockExtras";

function saveSetting(key: string, value: string) {
  localStorage.setItem(key, value);
  invoke("save_setting", { key, value }).catch(console.error);
}

function readBool(val: string | null): boolean {
  return val === "true";
}

export type NotchPanelChoice = "calendar" | "command-center" | "devices";

function asPanelChoice(val: unknown): NotchPanelChoice {
  return val === "command-center" || val === "devices" ? val : "calendar";
}

export function useSettings() {
  const [autostart, setAutostart] = useState(false);
  const [weatherEnabled, setWeatherEnabled] = useState(true);
  const [calendarEnabled, setCalendarEnabled] = useState(true);
  const [timerEnabled, setTimerEnabled] = useState(true);
  const [timerSoundEnabled, setTimerSoundEnabled] = useState(true);
  const [stopwatchEnabled, setStopwatchEnabled] = useState(true);
  const [musicModeEnabled, setMusicModeEnabled] = useState(true);
  const [musicCompactNotch, setMusicCompactNotch] = useState(true);
  const [volumeOverlayEnabled, setVolumeOverlayEnabled] = useState(true);
  const [volumeEdgeEnabled, setVolumeEdgeEnabled] = useState(
    () => localStorage.getItem("nook-volume-edge-enabled") !== "false"
  );
  const [brightnessOverlayEnabled, setBrightnessOverlayEnabled] = useState(
    () => localStorage.getItem("nook-brightness-overlay-enabled") !== "false"
  );
  const [brightnessEdgeEnabled, setBrightnessEdgeEnabled] = useState(
    () => localStorage.getItem("nook-brightness-edge-enabled") !== "false"
  );
  const [mediaAmbienceEnabled, setMediaAmbienceEnabled] = useState(true);
  const [mediaCompactGlowEnabled, setMediaCompactGlowEnabled] = useState(true);
  const [mediaLayout, setMediaLayout] = useState<"classic" | "compact">(
    () => (localStorage.getItem("nook-media-layout") as "classic" | "compact") || "classic"
  );
  const [cornersEnabled, setCornersEnabled] = useState(
    () => localStorage.getItem("nook-corners-enabled") === "true"
  );
  const [showUpdateIndicator, setShowUpdateIndicator] = useState(
    () => localStorage.getItem("nook-show-update-indicator") !== "false"
  );
  const [timeFormat24h, setTimeFormat24h] = useState(
    () => localStorage.getItem("nook-time-format-24h") === "true"
  );
  const [tempUnitFahrenheit, setTempUnitFahrenheit] = useState(false);
  const [cityName, setCityName] = useState("");
  const [citySearchResults, setCitySearchResults] = useState<
    Array<{ name: string; country: string; latitude: number; longitude: number }>
  >([]);
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  // The saved/selected city; the search only runs when the input differs from it.
  const committedCityRef = useRef("");
  const [statusWidgets, setStatusWidgets] = useState<WidgetConfig>({
    left: ["weather"],
    right: ["battery"],
  });
  const [dockEnabled, setDockEnabled] = useState(true);
  const [dockPreviewEnabled, setDockPreviewEnabled] = useState(true);
  const [dockSearchEnabled, setDockSearchEnabled] = useState(true);
  const [dockCalendarEnabled, setDockCalendarEnabled] = useState(true);
  const [controlsPanelEnabled, setControlsPanelEnabled] = useState(true);
  const [devicesPanelEnabled, setDevicesPanelEnabled] = useState(false);
  const [notchRememberPanel, setNotchRememberPanel] = useState(
    () => (localStorage.getItem("nook-notch-remember-panel")) !== "false"
  );
  const [notchDefaultPanel, setNotchDefaultPanel] = useState<NotchPanelChoice>(() =>
    asPanelChoice(localStorage.getItem("nook-notch-default-panel"))
  );
  const [notchEdgeDelay, setNotchEdgeDelay] = useState(
    () => parseInt(localStorage.getItem("nook-notch-edge-delay") ?? "0") || 0
  );
  const [dockEdgeDelay, setDockEdgeDelay] = useState(
    () => parseInt(localStorage.getItem("nook-dock-edge-delay") ?? "0") || 0
  );
  const [shelfPersist, setShelfPersist] = useState(
    () => (localStorage.getItem("nook-shelf-persist")) === "true"
  );
  const [dockSeparatorEnabled, setDockSeparatorEnabled] = useState(
    () => (localStorage.getItem("nook-dock-separator-enabled")) !== "false"
  );
  const [dockTaskView, setDockTaskView] = useState(
    () => (localStorage.getItem("nook-dock-task-view")) === "true"
  );
  const [dockExtrasPosition, setDockExtrasPosition] = useState(
    () => localStorage.getItem("nook-dock-extras-position") ?? "start"
  );
  const [dockExtrasDrives, setDockExtrasDrives] = useState(
    () => (localStorage.getItem("nook-dock-extras-drives")) === "true"
  );
  const [dockExtrasHiddenDrives, setDockExtrasHiddenDrives] = useState(
    () => localStorage.getItem("nook-dock-extras-hidden-drives") ?? ""
  );
  const [dockExtrasRecycleBin, setDockExtrasRecycleBin] = useState(
    () => (localStorage.getItem("nook-dock-extras-recycle-bin")) === "true"
  );
  const [dockExtrasFolders, setDockExtrasFolders] = useState<string | null>(
    () => localStorage.getItem("nook-dock-extras-folders") ?? DEFAULT_ENABLED_FOLDERS
  );
  const [dockExtrasCustomFolders, setDockExtrasCustomFolders] = useState<string | null>(
    () => localStorage.getItem("nook-dock-extras-custom-folders")
  );
  const [dockIconOnly, setDockIconOnly] = useState(
    () => localStorage.getItem("nook-dock-icon-only") === "true"
  );
  const [startIcon, setStartIcon] = useState(
    () => localStorage.getItem("nook-start-icon") || "default"
  );
  const [dockAdaptive, setDockAdaptive] = useState(
    () => localStorage.getItem("nook-dock-adaptive") === "true"
  );
  const [dockWinNumberEnabled, setDockWinNumberEnabled] = useState(
    () => localStorage.getItem("nook-dock-win-number-enabled") !== "false"
  );
  const [dockMixedReorder, setDockMixedReorder] = useState(
    () => localStorage.getItem("nook-dock-mixed-reorder") === "true"
  );
  const [dockMode, setDockMode] = useState(() => {
    const raw = localStorage.getItem("nook-dock-mode") || "smart";
    return raw === "auto-hide" ? "smart" : raw;
  });
  const [notchMode, setNotchMode] = useState("fixed");
  const [dockMonitorMode, setDockMonitorMode] = useState<MonitorMode>(
    () => (localStorage.getItem("nook-dock-monitor-mode") as MonitorMode) || "primary"
  );
  const [dockMonitorId, setDockMonitorId] = useState(
    () => localStorage.getItem("nook-dock-monitor-id") || ""
  );
  const [notchMonitorMode, setNotchMonitorMode] = useState<MonitorMode>(
    () => (localStorage.getItem("nook-notch-monitor-mode") as MonitorMode) || "primary"
  );
  const [notchMonitorId, setNotchMonitorId] = useState(
    () => localStorage.getItem("nook-notch-monitor-id") || ""
  );
  const [dockModeByMonitor, setDockModeByMonitor] = useState<Record<string, string>>({});
  const [notchModeByMonitor, setNotchModeByMonitor] = useState<Record<string, string>>({});
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [lowBatteryThreshold, setLowBatteryThreshold] = useState(20);
  const [hasBattery, setHasBattery] = useState(true);
  const [updateStatus, setUpdateStatus] = useState<
    "idle" | "checking" | "available" | "uptodate" | "error" | "downloading" | "installing"
  >("idle");
  const [updateVersion, setUpdateVersion] = useState("");
  const [appVersion, setAppVersion] = useState("");
  const [autoUpdate, setAutoUpdate] = useState(
    () => localStorage.getItem("nook-auto-update") === "true"
  );
  const [scale, setScale] = useState(
    () => parseFloat(localStorage.getItem("nook-scale") || "1.0")
  );
  const [themeMode, setThemeMode] = useState(
    () => localStorage.getItem("nook-theme-mode") || "dark"
  );
  const [themeColor, setThemeColor] = useState(
    () => localStorage.getItem("nook-theme-color") || "#FF8A3D"
  );
  const [themeOpacity, setThemeOpacity] = useState(() => {
    const val = localStorage.getItem("nook-theme-opacity");
    return val !== null ? parseFloat(val) : 0.8;
  });
  const [themeSaturation, setThemeSaturation] = useState(() => {
    const val = localStorage.getItem("nook-theme-saturation");
    return val !== null ? parseFloat(val) : 0.5;
  });
  const [themeBrightness, setThemeBrightness] = useState(() => {
    const val = localStorage.getItem("nook-theme-brightness");
    return val !== null ? parseFloat(val) : 0.15;
  });
  const [exportStatus, setExportStatus] = useState<"idle" | "exporting" | "success" | "error">("idle");
  const [importStatus, setImportStatus] = useState<"idle" | "importing" | "success" | "error">("idle");
  const [resetStatus, setResetStatus] = useState<"idle" | "confirm" | "resetting">("idle");
  const [uninstallStatus, setUninstallStatus] = useState<"idle" | "confirm" | "uninstalling" | "error">("idle");
  const [uninstallError, setUninstallError] = useState("");

  // ── Load all settings from backend + localStorage ──
  const loadAllSettings = useCallback(async () => {
    try {
      const settings: Record<string, string> = await invoke("load_settings");
      const getVal = (key: string) => {
        const val = settings[key];
        if (val !== undefined && val !== null) return String(val);
        return localStorage.getItem(key);
      };

      const apply = <T>(val: string | null, setter: (v: T) => void, transform: (v: string) => T) => {
        if (val !== null) setter(transform(val));
      };

      apply(getVal("nook-weather-enabled"), setWeatherEnabled, readBool);
      apply(getVal("nook-calendar-enabled"), setCalendarEnabled, readBool);
      apply(getVal("nook-timer-enabled") ?? getVal("nook-calendar-enabled"), setTimerEnabled, readBool);
      apply(getVal("nook-timer-sound-enabled"), setTimerSoundEnabled, readBool);
      apply(getVal("nook-stopwatch-enabled") ?? getVal("nook-calendar-enabled"), setStopwatchEnabled, readBool);
      apply(getVal("nook-music-mode-enabled"), setMusicModeEnabled, readBool);
      apply(getVal("nook-music-compact-notch"), setMusicCompactNotch, readBool);
      apply(getVal("nook-volume-overlay-enabled"), setVolumeOverlayEnabled, readBool);
      apply(getVal("nook-brightness-overlay-enabled"), setBrightnessOverlayEnabled, readBool);
      apply(getVal("nook-media-ambience-enabled"), setMediaAmbienceEnabled, readBool);
      apply(getVal("nook-media-compact-glow-enabled"), setMediaCompactGlowEnabled, readBool);
      apply(getVal("nook-corners-enabled"), setCornersEnabled, readBool);
      apply(getVal("nook-time-format-24h"), setTimeFormat24h, readBool);
      apply(getVal("nook-show-update-indicator"), setShowUpdateIndicator, readBool);
      apply(getVal("nook-auto-update"), setAutoUpdate, readBool);
      apply(getVal("nook-volume-edge-enabled"), setVolumeEdgeEnabled, readBool);
      apply(getVal("nook-brightness-edge-enabled"), setBrightnessEdgeEnabled, readBool);
      apply(getVal("nook-dock-enabled"), setDockEnabled, readBool);
      apply(getVal("nook-dock-preview-enabled"), setDockPreviewEnabled, readBool);
      apply(getVal("nook-dock-search-enabled"), setDockSearchEnabled, readBool);
      apply(getVal("nook-dock-calendar-enabled"), setDockCalendarEnabled, readBool);
      apply(getVal("nook-dock-icon-only"), setDockIconOnly, readBool);
      apply(getVal("nook-start-icon"), setStartIcon, (v) => v);
      apply(getVal("nook-dock-adaptive"), setDockAdaptive, readBool);
      apply(getVal("nook-dock-win-number-enabled"), setDockWinNumberEnabled, readBool);
      apply(getVal("nook-dock-mixed-reorder"), setDockMixedReorder, readBool);

      apply(getVal("nook-temp-unit"), setTempUnitFahrenheit, (v) => v === "fahrenheit");
      apply(getVal("nook-scale"), setScale, parseFloat);
      apply(getVal("nook-low-battery-threshold"), setLowBatteryThreshold, parseInt);

      apply(getVal("nook-notch-mode"), setNotchMode, (v) => (v === "auto-hide" ? "smart" : v));
      apply(getVal("nook-dock-mode"), setDockMode, (v) => (v === "auto-hide" ? "smart" : v));

      apply(getVal("nook-dock-monitor-mode"), setDockMonitorMode, (v) => v as MonitorMode);
      apply(getVal("nook-dock-monitor-id"), setDockMonitorId, (v) => v);
      apply(getVal("nook-notch-monitor-mode"), setNotchMonitorMode, (v) => v as MonitorMode);
      apply(getVal("nook-notch-monitor-id"), setNotchMonitorId, (v) => v);

      const dockByMonVal = getVal("nook-dock-mode-by-monitor");
      if (dockByMonVal) {
        try { setDockModeByMonitor(JSON.parse(dockByMonVal)); } catch {}
      }
      const notchByMonVal = getVal("nook-notch-mode-by-monitor");
      if (notchByMonVal) {
        try { setNotchModeByMonitor(JSON.parse(notchByMonVal)); } catch {}
      }

      const savedCity = getVal("nook-weather-city");
      if (savedCity) {
        committedCityRef.current = savedCity;
        setCityName(savedCity);
      }

      apply(getVal("nook-theme-mode"), setThemeMode, (v) => v);
      apply(getVal("nook-theme-color"), setThemeColor, (v) => v);
      apply(getVal("nook-theme-opacity"), setThemeOpacity, parseFloat);
      apply(getVal("nook-theme-saturation"), setThemeSaturation, parseFloat);
      apply(getVal("nook-theme-brightness"), setThemeBrightness, parseFloat);

      const widgetsVal = getVal("nook-status-widgets");
      if (widgetsVal) {
        try {
          const parsed = JSON.parse(widgetsVal);
          if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
            setStatusWidgets(parsed);
          }
        } catch {}
      }
    } catch (e) {
      console.error("Failed to load settings:", e);
    }
  }, []);

  // ── Initialize on mount ──
  useEffect(() => {
    loadAllSettings();

    isEnabled()
      .then(setAutostart)
      .catch(() => {});

    getVersion()
      .then((ver) => setAppVersion(ver))
      .catch(() => setAppVersion(""));

    invoke<boolean>("has_battery").then(setHasBattery).catch(() => {});

    checkForUpdates(false);
  }, []);

  useEffect(() => {
    const refreshMonitors = () => {
      invoke<MonitorInfo[]>("get_monitors").then(setMonitors).catch(() => {});
    };
    refreshMonitors();
    const unlisten = listen("monitors-changed", refreshMonitors);
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // ── Sync settings from other windows ──
  useSettingsSync({
    "nook-dock-mode": setDockMode,
    "nook-notch-mode": setNotchMode,
    "nook-dock-monitor-mode": (v) => setDockMonitorMode(v as MonitorMode),
    "nook-dock-monitor-id": setDockMonitorId,
    "nook-notch-monitor-mode": (v) => setNotchMonitorMode(v as MonitorMode),
    "nook-notch-monitor-id": setNotchMonitorId,
    "nook-dock-mode-by-monitor": (v) => { try { setDockModeByMonitor(JSON.parse(v)); } catch {} },
    "nook-notch-mode-by-monitor": (v) => { try { setNotchModeByMonitor(JSON.parse(v)); } catch {} },
    "nook-dock-enabled": setDockEnabled,
    "nook-dock-icon-only": setDockIconOnly,
    "nook-start-icon": setStartIcon,
    "nook-dock-adaptive": setDockAdaptive,
    "nook-dock-win-number-enabled": setDockWinNumberEnabled,
    "nook-dock-preview-enabled": setDockPreviewEnabled,
    "nook-dock-search-enabled": setDockSearchEnabled,
    "nook-dock-calendar-enabled": setDockCalendarEnabled,
    "nook-dock-mixed-reorder": setDockMixedReorder,
    "nook-weather-enabled": setWeatherEnabled,
    "nook-calendar-enabled": setCalendarEnabled,
    "nook-timer-enabled": setTimerEnabled,
    "nook-timer-sound-enabled": setTimerSoundEnabled,
    "nook-stopwatch-enabled": setStopwatchEnabled,
    "nook-music-mode-enabled": setMusicModeEnabled,
    "nook-music-compact-notch": setMusicCompactNotch,
    "nook-media-ambience-enabled": setMediaAmbienceEnabled,
    "nook-media-compact-glow-enabled": setMediaCompactGlowEnabled,
    "nook-media-layout": setMediaLayout,
    "nook-corners-enabled": setCornersEnabled,
    "nook-show-update-indicator": setShowUpdateIndicator,
    "nook-time-format-24h": setTimeFormat24h,
    "nook-low-battery-threshold": setLowBatteryThreshold,
    "nook-scale": setScale,
    "nook-temp-unit": (v) => setTempUnitFahrenheit(v === "fahrenheit"),
    "nook-auto-update": setAutoUpdate,
    "nook-volume-overlay-enabled": setVolumeOverlayEnabled,
    "nook-volume-edge-enabled": setVolumeEdgeEnabled,
    "nook-brightness-overlay-enabled": setBrightnessOverlayEnabled,
    "nook-brightness-edge-enabled": setBrightnessEdgeEnabled,
    "nook-theme-mode": setThemeMode,
    "nook-theme-color": setThemeColor,
    "nook-theme-opacity": setThemeOpacity,
    "nook-theme-saturation": setThemeSaturation,
    "nook-theme-brightness": setThemeBrightness,
    "nook-weather-city": (v) => {
      committedCityRef.current = v || "";
      setCityName(v || "");
    },
  });

  // System accent changes (adaptive theme) are applied by theme.ts using the
  // saved saturation/brightness, so the sliders intentionally stay as saved.

  // ── City search debounce ──
  useEffect(() => {
    if (cityName === committedCityRef.current || cityName.trim().length < 2) {
      setCitySearchResults([]);
      setShowCityDropdown(false);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=5&language=en&format=json`
        );
        const data = await res.json();
        if (data.results && data.results.length > 0) {
          setCitySearchResults(
            data.results.map((r: any) => ({
              name: r.name,
              country: r.country || "",
              latitude: r.latitude,
              longitude: r.longitude,
            }))
          );
          setShowCityDropdown(true);
        } else {
          setCitySearchResults([]);
        }
      } catch {
        setCitySearchResults([]);
      }
    }, 300);

    return () => clearTimeout(timeout);
  }, [cityName]);

  // ── Update checker ──
  const checkForUpdates = async (manual = true) => {
    setUpdateStatus("checking");
    try {
      const result = await invoke<UpdateCheckResult>("check_for_updates", { force: manual });
      if (result.available) {
        setUpdateStatus("available");
        setUpdateVersion(result.version ?? "");
      } else {
        setUpdateStatus("uptodate");
      }
    } catch (e) {
      console.error("Updater error:", e);
      setUpdateStatus("error");
    }
  };

  const installUpdate = async () => {
    try {
      setUpdateStatus("downloading");
      await invoke("install_update");
      setUpdateStatus("idle");
    } catch (e) {
      console.error(e);
      setUpdateStatus("error");
    }
  };

  // Reflect install progress triggered from any window (including auto-update).
  useEffect(() => {
    const unlisten = listen<{ status: string; progress?: number }>("auto-update-status", (event) => {
      switch (event.payload.status) {
        case "downloading":
          setUpdateStatus("downloading");
          break;
        case "installing":
          setUpdateStatus("installing");
          break;
        case "done":
          setUpdateStatus((prev) => (prev === "downloading" || prev === "installing" ? "idle" : prev));
          break;
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // ── Autostart ──
  const toggleAutostart = async () => {
    try {
      const currentlyEnabled = await isEnabled();
      if (currentlyEnabled) {
        await disable();
        setAutostart(false);
      } else {
        await enable();
        setAutostart(true);
      }
    } catch (err) {}
  };

  // ── Simple boolean toggles ──
  const toggleWeather = () => {
    const next = !weatherEnabled;
    setWeatherEnabled(next);
    saveSetting("nook-weather-enabled", String(next));
  };

  const toggleCalendar = () => {
    const next = !calendarEnabled;
    setCalendarEnabled(next);
    saveSetting("nook-calendar-enabled", String(next));
  };

  const toggleTimerEnabled = () => {
    const next = !timerEnabled;
    setTimerEnabled(next);
    saveSetting("nook-timer-enabled", String(next));
  };

  const toggleTimerSound = () => {
    const next = !timerSoundEnabled;
    setTimerSoundEnabled(next);
    saveSetting("nook-timer-sound-enabled", String(next));
  };

  const toggleStopwatchEnabled = () => {
    const next = !stopwatchEnabled;
    setStopwatchEnabled(next);
    saveSetting("nook-stopwatch-enabled", String(next));
  };

  const toggleMusicMode = () => {
    const next = !musicModeEnabled;
    setMusicModeEnabled(next);
    saveSetting("nook-music-mode-enabled", String(next));
  };

  const toggleMusicCompactNotch = () => {
    const next = !musicCompactNotch;
    setMusicCompactNotch(next);
    saveSetting("nook-music-compact-notch", String(next));
  };

  const toggleMediaLayout = (layout: "classic" | "compact") => {
    setMediaLayout(layout);
    saveSetting("nook-media-layout", layout);
  };

  const toggleVolumeOverlay = () => {
    const next = !volumeOverlayEnabled;
    setVolumeOverlayEnabled(next);
    saveSetting("nook-volume-overlay-enabled", String(next));
  };

  const toggleVolumeEdge = () => {
    const next = !volumeEdgeEnabled;
    setVolumeEdgeEnabled(next);
    saveSetting("nook-volume-edge-enabled", String(next));
  };

  const toggleBrightnessOverlay = () => {
    const next = !brightnessOverlayEnabled;
    setBrightnessOverlayEnabled(next);
    saveSetting("nook-brightness-overlay-enabled", String(next));
  };

  const toggleBrightnessEdge = () => {
    const next = !brightnessEdgeEnabled;
    setBrightnessEdgeEnabled(next);
    saveSetting("nook-brightness-edge-enabled", String(next));
  };

  const toggleAmbience = () => {
    const next = !mediaAmbienceEnabled;
    setMediaAmbienceEnabled(next);
    saveSetting("nook-media-ambience-enabled", String(next));
  };

  const toggleCompactGlow = () => {
    const next = !mediaCompactGlowEnabled;
    setMediaCompactGlowEnabled(next);
    saveSetting("nook-media-compact-glow-enabled", String(next));
  };

  const toggleCorners = () => {
    const next = !cornersEnabled;
    setCornersEnabled(next);
    saveSetting("nook-corners-enabled", String(next));
  };

  const toggleUpdateIndicator = () => {
    const next = !showUpdateIndicator;
    setShowUpdateIndicator(next);
    saveSetting("nook-show-update-indicator", String(next));
  };

  const toggleTimeFormat24h = () => {
    const next = !timeFormat24h;
    setTimeFormat24h(next);
    saveSetting("nook-time-format-24h", String(next));
  };

  const toggleTempUnit = () => {
    const next = !tempUnitFahrenheit;
    setTempUnitFahrenheit(next);
    saveSetting("nook-temp-unit", next ? "fahrenheit" : "celsius");
  };

  const toggleDock = () => {
    const next = !dockEnabled;
    setDockEnabled(next);
    saveSetting("nook-dock-enabled", String(next));
  };

  const toggleDockPreview = () => {
    const next = !dockPreviewEnabled;
    setDockPreviewEnabled(next);
    saveSetting("nook-dock-preview-enabled", String(next));
  };

  const toggleDockSearch = () => {
    const next = !dockSearchEnabled;
    setDockSearchEnabled(next);
    saveSetting("nook-dock-search-enabled", String(next));
  };

  const toggleDockCalendar = () => {
    const next = !dockCalendarEnabled;
    setDockCalendarEnabled(next);
    saveSetting("nook-dock-calendar-enabled", String(next));
  };

  const toggleDockMixedReorder = () => {
    const next = !dockMixedReorder;
    setDockMixedReorder(next);
    saveSetting("nook-dock-mixed-reorder", String(next));
  };

  const toggleDockIconOnly = () => {
    const next = !dockIconOnly;
    setDockIconOnly(next);
    saveSetting("nook-dock-icon-only", String(next));
  };

  const handleStartIconChange = (icon: string) => {
    setStartIcon(icon);
    // Custom icons are data URLs and could exceed the localStorage quota.
    try {
      localStorage.setItem("nook-start-icon", icon);
    } catch (e) {
      console.error("Failed to store start icon locally:", e);
    }
    invoke("save_setting", { key: "nook-start-icon", value: icon }).catch(console.error);
  };

  const toggleDockAdaptive = () => {
    const next = !dockAdaptive;
    setDockAdaptive(next);
    saveSetting("nook-dock-adaptive", String(next));
  };

  const toggleDockWinNumber = () => {
    const next = !dockWinNumberEnabled;
    setDockWinNumberEnabled(next);
    saveSetting("nook-dock-win-number-enabled", String(next));
  };

  const toggleAutoUpdate = () => {
    const next = !autoUpdate;
    setAutoUpdate(next);
    saveSetting("nook-auto-update", String(next));
  };

  const toggleControlsPanel = () => {
    const next = !controlsPanelEnabled;
    setControlsPanelEnabled(next);
    saveSetting("nook-notch-command-center-enabled", String(next));
  };

  const toggleDevicesPanel = () => {
    const next = !devicesPanelEnabled;
    setDevicesPanelEnabled(next);
    saveSetting("nook-notch-devices-enabled", String(next));
  };

  const toggleNotchRememberPanel = () => {
    const next = !notchRememberPanel;
    setNotchRememberPanel(next);
    saveSetting("nook-notch-remember-panel", String(next));
  };

  const changeNotchDefaultPanel = (panel: NotchPanelChoice) => {
    setNotchDefaultPanel(panel);
    saveSetting("nook-notch-default-panel", panel);
  };

  const handleNotchEdgeDelayChange = (val: number) => {
    setNotchEdgeDelay(val);
    saveSetting("nook-notch-edge-delay", val.toString());
  };

  const handleDockEdgeDelayChange = (val: number) => {
    setDockEdgeDelay(val);
    saveSetting("nook-dock-edge-delay", val.toString());
  };

  const toggleShelfPersist = () => {
    const next = !shelfPersist;
    setShelfPersist(next);
    saveSetting("nook-shelf-persist", String(next));
  };

  const toggleDockSeparator = () => {
    const next = !dockSeparatorEnabled;
    setDockSeparatorEnabled(next);
    saveSetting("nook-dock-separator-enabled", String(next));
  };

  const toggleDockTaskView = () => {
    const next = !dockTaskView;
    setDockTaskView(next);
    saveSetting("nook-dock-task-view", String(next));
  };

  const handleDockExtrasPositionChange = (position: string) => {
    setDockExtrasPosition(position);
    saveSetting("nook-dock-extras-position", position);
  };

  const toggleDockExtrasDrives = () => {
    const next = !dockExtrasDrives;
    setDockExtrasDrives(next);
    saveSetting("nook-dock-extras-drives", String(next));
  };

  const toggleDockExtrasDrive = (letter: string) => {
    const next = toggleHiddenDrive(dockExtrasHiddenDrives, letter);
    setDockExtrasHiddenDrives(next);
    saveSetting("nook-dock-extras-hidden-drives", next);
  };

  const toggleDockExtrasRecycleBin = () => {
    const next = !dockExtrasRecycleBin;
    setDockExtrasRecycleBin(next);
    saveSetting("nook-dock-extras-recycle-bin", String(next));
  };

  const toggleDockExtraFolder = (id: string) => {
    const next = toggleEnabledFolder(dockExtrasFolders, id);
    setDockExtrasFolders(next);
    saveSetting("nook-dock-extras-folders", next);
  };

  const handleAddDockExtraFolder = async () => {
    try {
      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
      const selected = await openDialog({
        title: "Add a folder to the dock",
        directory: true,
        multiple: false,
      });
      if (typeof selected === "string") {
        const next = addCustomFolder(dockExtrasCustomFolders, selected);
        setDockExtrasCustomFolders(next);
        saveSetting("nook-dock-extras-custom-folders", next);
      }
    } catch (e) {
      console.error("Folder picker failed:", e);
    }
  };

  const handleRemoveDockExtraFolder = (path: string) => {
    const next = removeCustomFolder(dockExtrasCustomFolders, path);
    setDockExtrasCustomFolders(next);
    saveSetting("nook-dock-extras-custom-folders", next);
  };

  // ── Value setters ──
  const setDockModeValue = (newMode: string) => {
    setDockMode(newMode);
    saveSetting("nook-dock-mode", newMode);
  };

  const setNotchModeValue = (newMode: string) => {
    setNotchMode(newMode);
    saveSetting("nook-notch-mode", newMode);
  };

  const setDockMonitorModeValue = (mode: MonitorMode) => {
    setDockMonitorMode(mode);
    saveSetting("nook-dock-monitor-mode", mode);
  };

  const setDockMonitorIdValue = (id: string) => {
    setDockMonitorId(id);
    saveSetting("nook-dock-monitor-id", id);
  };

  const setNotchMonitorModeValue = (mode: MonitorMode) => {
    setNotchMonitorMode(mode);
    saveSetting("nook-notch-monitor-mode", mode);
  };

  const setNotchMonitorIdValue = (id: string) => {
    setNotchMonitorId(id);
    saveSetting("nook-notch-monitor-id", id);
  };

  const setDockModeForMonitor = (monitorId: string, mode: string | null) => {
    setDockModeByMonitor((prev) => {
      const next = { ...prev };
      if (mode === null) delete next[monitorId]; else next[monitorId] = mode;
      saveSetting("nook-dock-mode-by-monitor", JSON.stringify(next));
      return next;
    });
  };

  const replaceDockModesByMonitor = (next: Record<string, string>) => {
    setDockModeByMonitor(next);
    saveSetting("nook-dock-mode-by-monitor", JSON.stringify(next));
  };

  const replaceNotchModesByMonitor = (next: Record<string, string>) => {
    setNotchModeByMonitor(next);
    saveSetting("nook-notch-mode-by-monitor", JSON.stringify(next));
  };

  const setNotchModeForMonitor = (monitorId: string, mode: string | null) => {
    setNotchModeByMonitor((prev) => {
      const next = { ...prev };
      if (mode === null) delete next[monitorId]; else next[monitorId] = mode;
      saveSetting("nook-notch-mode-by-monitor", JSON.stringify(next));
      return next;
    });
  };

  const handleThresholdChange = (val: number) => {
    setLowBatteryThreshold(val);
    saveSetting("nook-low-battery-threshold", val.toString());
  };

  const handleScaleChange = (val: number) => {
    setScale(val);
    saveSetting("nook-scale", val.toString());
  };

  const handleWidgetsChange = (config: WidgetConfig) => {
    setStatusWidgets(config);
    saveSetting("nook-status-widgets", JSON.stringify(config));
  };

  // ── Theme handlers ──
  const handleThemeModeChange = async (mode: string) => {
    setThemeMode(mode);
    saveSetting("nook-theme-mode", mode);

    if (mode === "adaptive") {
      try {
        const accentHex = await invoke<string>("get_system_accent_color");
        const hsl = hexToHsl(accentHex);
        setThemeSaturation(hsl.s / 100);
        saveSetting("nook-theme-saturation", String(hsl.s / 100));
        setThemeBrightness(hsl.l / 100);
        saveSetting("nook-theme-brightness", String(hsl.l / 100));
      } catch (e) {
        console.error("Failed to parse adaptive accent HSL:", e);
      }
    }
  };

  const handleThemeColorChange = (color: string) => {
    setThemeColor(color);
    saveSetting("nook-theme-color", color);

    try {
      const hsl = hexToHsl(color);
      setThemeSaturation(hsl.s / 100);
      saveSetting("nook-theme-saturation", String(hsl.s / 100));
      setThemeBrightness(hsl.l / 100);
      saveSetting("nook-theme-brightness", String(hsl.l / 100));
    } catch (e) {
      console.error("Failed to parse custom color HSL:", e);
    }
  };

  const handleOpacityChange = (value: number) => {
    setThemeOpacity(value);
    saveSetting("nook-theme-opacity", String(value));
  };

  const handleSaturationChange = (value: number) => {
    setThemeSaturation(value);
    saveSetting("nook-theme-saturation", String(value));
  };

  const handleBrightnessChange = (value: number) => {
    setThemeBrightness(value);
    saveSetting("nook-theme-brightness", String(value));
  };

  // ── City search ──
  const selectCity = async (city: {
    name: string;
    country: string;
    latitude: number;
    longitude: number;
  }) => {
    committedCityRef.current = city.name;
    setCityName(city.name);
    setShowCityDropdown(false);
    setCitySearchResults([]);
    localStorage.setItem("nook-weather-city", city.name);
    localStorage.setItem("nook-weather-lat", city.latitude.toString());
    localStorage.setItem("nook-weather-lon", city.longitude.toString());
    await invoke("save_setting", { key: "nook-weather-lat", value: city.latitude.toString() }).catch(() => {});
    await invoke("save_setting", { key: "nook-weather-lon", value: city.longitude.toString() }).catch(() => {});
    await invoke("save_setting", { key: "nook-weather-city", value: city.name }).catch(() => {});
    emit("weather-refresh", { lat: city.latitude, lon: city.longitude });
  };

  const handleCityClear = async () => {
    committedCityRef.current = "";
    setCityName("");
    setShowCityDropdown(false);
    setCitySearchResults([]);
    localStorage.removeItem("nook-weather-city");
    localStorage.removeItem("nook-weather-lat");
    localStorage.removeItem("nook-weather-lon");
    await invoke("save_setting", { key: "nook-weather-lat", value: null }).catch(() => {});
    await invoke("save_setting", { key: "nook-weather-lon", value: null }).catch(() => {});
    await invoke("save_setting", { key: "nook-weather-city", value: null }).catch(() => {});
    emit("weather-refresh", true);
  };

  // ── Export / Import ──
  const handleExportSettings = async () => {
    setExportStatus("exporting");
    try {
      const { save: saveDialog } = await import("@tauri-apps/plugin-dialog");
      const settingsJson = await invoke<string>("export_settings");
      const filePath = await saveDialog({
        title: "Export Nook Settings",
        defaultPath: "nook-settings.json",
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (filePath) {
        await invoke("write_settings_to_path", { path: filePath, content: settingsJson });
        setExportStatus("success");
        setTimeout(() => setExportStatus("idle"), 2000);
      } else {
        setExportStatus("idle");
      }
    } catch (e) {
      console.error("Export failed:", e);
      setExportStatus("error");
      setTimeout(() => setExportStatus("idle"), 3000);
    }
  };

  const handleImportSettings = async () => {
    setImportStatus("importing");
    try {
      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
      const filePath = await openDialog({
        title: "Import Nook Settings",
        filters: [{ name: "JSON", extensions: ["json"] }],
        multiple: false,
      });
      if (filePath) {
        const content = await invoke<string>("read_settings_from_path", { path: filePath as string });
        await invoke("import_settings", { settings: content });
        // Mirror the imported values into localStorage so theme etc. apply now.
        try {
          const parsed = JSON.parse(content.replace(/^﻿/, ""));
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            for (const [rawKey, value] of Object.entries(parsed as Record<string, unknown>)) {
              const migrated = currentKey(rawKey);
              // A value saved under the current name wins over a legacy one.
              if (migrated && migrated in parsed) continue;
              const key = migrated ?? rawKey;
              if (value === null || value === undefined) {
                localStorage.removeItem(key);
              } else {
                localStorage.setItem(key, typeof value === "object" ? JSON.stringify(value) : String(value));
              }
            }
          }
        } catch (e) {
          console.error("Failed to mirror imported settings to localStorage:", e);
        }
        await loadAllSettings();
        setImportStatus("success");
        setTimeout(() => setImportStatus("idle"), 2000);
      } else {
        setImportStatus("idle");
      }
    } catch (e) {
      console.error("Import failed:", e);
      setImportStatus("error");
      setTimeout(() => setImportStatus("idle"), 3000);
    }
  };

  const handleResetSettings = async () => {
    if (resetStatus === "idle") {
      setResetStatus("confirm");
      setTimeout(() => setResetStatus((s) => (s === "confirm" ? "idle" : s)), 4000);
      return;
    }
    if (resetStatus !== "confirm") return;

    setResetStatus("resetting");
    try {
      await invoke("reset_settings");
      localStorage.clear();
      await invoke("restart_nook");
    } catch (e) {
      console.error("Reset failed:", e);
      setResetStatus("idle");
    }
  };

  const handleUninstallNook = async () => {
    if (uninstallStatus === "idle" || uninstallStatus === "error") {
      setUninstallStatus("confirm");
      setTimeout(() => setUninstallStatus((s) => (s === "confirm" ? "idle" : s)), 4000);
      return;
    }
    if (uninstallStatus !== "confirm") return;

    setUninstallStatus("uninstalling");
    try {
      await invoke("uninstall_nook");
    } catch (e) {
      console.error("Uninstall failed:", e);
      setUninstallError(typeof e === "string" ? e : String((e as Error)?.message ?? e));
      setUninstallStatus("error");
      setTimeout(() => setUninstallStatus((s) => (s === "error" ? "idle" : s)), 12000);
    }
  };

  return {
    // System
    autostart,
    toggleAutostart,
    autoUpdate,
    toggleAutoUpdate,
    lowBatteryThreshold,
    handleThresholdChange,
    timeFormat24h,
    toggleTimeFormat24h,
    showUpdateIndicator,
    toggleUpdateIndicator,
    scale,
    handleScaleChange,
    cornersEnabled,
    toggleCorners,

    // Theme
    themeMode,
    handleThemeModeChange,
    themeColor,
    handleThemeColorChange,
    themeOpacity,
    handleOpacityChange,
    themeSaturation,
    handleSaturationChange,
    themeBrightness,
    handleBrightnessChange,

    // Notch
    notchMode,
    setNotchModeValue,
    calendarEnabled,
    toggleCalendar,
    controlsPanelEnabled,
    toggleControlsPanel,
    devicesPanelEnabled,
    toggleDevicesPanel,
    notchRememberPanel,
    toggleNotchRememberPanel,
    notchDefaultPanel,
    changeNotchDefaultPanel,
    notchEdgeDelay,
    handleNotchEdgeDelayChange,
    shelfPersist,
    toggleShelfPersist,
    timerEnabled,
    toggleTimerEnabled,
    timerSoundEnabled,
    toggleTimerSound,
    stopwatchEnabled,
    toggleStopwatchEnabled,
    musicModeEnabled,
    toggleMusicMode,
    musicCompactNotch,
    toggleMusicCompactNotch,
    mediaLayout,
    toggleMediaLayout,
    mediaAmbienceEnabled,
    toggleAmbience,
    mediaCompactGlowEnabled,
    toggleCompactGlow,

    // Weather
    weatherEnabled,
    toggleWeather,
    tempUnitFahrenheit,
    toggleTempUnit,
    cityName,
    setCityName,
    citySearchResults,
    showCityDropdown,
    setShowCityDropdown,
    selectCity,
    handleCityClear,

    // Widgets
    statusWidgets,
    handleWidgetsChange,
    hasBattery,

    // Dock
    dockEnabled,
    toggleDock,
    dockMode,
    setDockModeValue,
    dockPreviewEnabled,
    toggleDockPreview,
    dockSearchEnabled,
    toggleDockSearch,
    dockCalendarEnabled,
    toggleDockCalendar,
    dockIconOnly,
    toggleDockIconOnly,
    startIcon,
    handleStartIconChange,
    dockAdaptive,
    toggleDockAdaptive,
    dockWinNumberEnabled,
    toggleDockWinNumber,
    dockMixedReorder,
    toggleDockMixedReorder,
    dockSeparatorEnabled,
    toggleDockSeparator,
    dockTaskView,
    toggleDockTaskView,
    dockEdgeDelay,
    handleDockEdgeDelayChange,
    dockExtrasPosition,
    handleDockExtrasPositionChange,
    dockExtrasDrives,
    toggleDockExtrasDrives,
    dockExtrasHiddenDrives,
    toggleDockExtrasDrive,
    dockExtrasRecycleBin,
    toggleDockExtrasRecycleBin,
    dockExtrasFolders,
    toggleDockExtraFolder,
    dockExtrasCustomFolders,
    handleAddDockExtraFolder,
    handleRemoveDockExtraFolder,

    monitors,
    dockMonitorMode,
    setDockMonitorModeValue,
    dockMonitorId,
    setDockMonitorIdValue,
    notchMonitorMode,
    setNotchMonitorModeValue,
    notchMonitorId,
    setNotchMonitorIdValue,
    dockModeByMonitor,
    setDockModeForMonitor,
    replaceDockModesByMonitor,
    notchModeByMonitor,
    setNotchModeForMonitor,
    replaceNotchModesByMonitor,

    // Overlays
    volumeOverlayEnabled,
    toggleVolumeOverlay,
    volumeEdgeEnabled,
    toggleVolumeEdge,
    brightnessOverlayEnabled,
    toggleBrightnessOverlay,
    brightnessEdgeEnabled,
    toggleBrightnessEdge,

    // Updates
    updateStatus,
    updateVersion,
    appVersion,
    checkForUpdates,
    installUpdate,

    exportStatus,
    importStatus,
    handleExportSettings,
    handleImportSettings,
    resetStatus,
    handleResetSettings,
    uninstallStatus,
    uninstallError,
    handleUninstallNook,

    // Utilities
    restartNook: () => invoke("restart_nook"),
    quitNook: () => invoke("quit_nook"),
  };
}
