import { motion, AnimatePresence, useAnimation } from "framer-motion";
import { useEffect, useState, useCallback, useRef, memo } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { UpdateCheckResult } from "./updater";
import "./App.css";
import { initTheme } from "./theme";
import { PlayIcon, PauseIcon, SkipBackIcon, SkipForwardIcon, VolumeLowIcon, VolumeHighIcon, MusicNoteIcon, AudioOutputIcon } from "./icons";
import { CompactMediaPlayer } from "./CompactMediaPlayer";
import { useWeather } from "./hooks/useWeather";
import { useSettingsSync } from "./hooks/useSettingsSync";
import { useTrailingThrottle } from "./hooks/useTrailingThrottle";
import { useCaldav } from "./hooks/useCaldav";
import { NotchCalendar } from "./components/NotchCalendar";
import { NotchClock, StopwatchReadout } from "./components/NotchClock";
import { useStopwatch } from "./hooks/useStopwatch";
import type { WidgetConfig } from "./components/StatusWidgetConfig";
import { NotchEyes } from "./components/NotchEyes";
import { SyncedLyrics } from "./components/SyncedLyrics";
import { TodoList } from "./components/TodoList";
import { FileShelf } from "./components/FileShelf";
import { WifiPanel } from "./components/WifiPanel";
import { BluetoothPanel } from "./components/BluetoothPanel";
import { SpotlightBar } from "./components/SpotlightBar";
import { ClipboardPanel } from "./components/ClipboardPanel";
import { NotesPanel } from "./components/NotesPanel";
import { FocusPanel, FocusRing } from "./components/FocusPanel";
import { SystemMonitor } from "./components/SystemMonitor";
import { useFocusSession, formatClock } from "./hooks/useFocusSession";
import { type NookMode, PANEL_MODES, OPTIONAL_PANELS, panelEnabled, carouselModes } from "./notchModes";
import {
  Cpu,
  MemoryStick,
  HardDrive,
  ArrowUpDown,
  Mic2,
  CheckSquare,
  Eye,
  FolderDown,
  ChevronRight,
  Sparkles,
  ClipboardList,
  NotebookPen,
  Target,
  Activity,
} from "lucide-react";


/**
 * Shared enter/exit for every notch panel. Content fades and un-blurs a beat
 * after the notch starts resizing, so it never pops in at the wrong size; the
 * outgoing panel leaves quickly so two panels never visibly overlap.
 */
const PANEL_MOTION = {
  initial: { opacity: 0, y: 6, scale: 0.985, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' },
  exit: { opacity: 0, scale: 0.985, filter: 'blur(4px)', transition: { duration: 0.12, ease: 'easeOut' } },
  transition: {
    opacity: { duration: 0.22, delay: 0.05, ease: 'easeOut' },
    filter: { duration: 0.24, delay: 0.05, ease: 'easeOut' },
    y: { type: 'spring', stiffness: 380, damping: 30 },
    scale: { type: 'spring', stiffness: 380, damping: 30 },
  },
} as const;

/** True if the wheel event should scroll something inside the notch rather than switch panels. */
function scrollsInside(target: HTMLElement, root: Element | null, dx: number, dy: number): boolean {
  const vertical = Math.abs(dy) >= Math.abs(dx);
  const delta = vertical ? dy : dx;
  for (let el: HTMLElement | null = target; el && el !== root; el = el.parentElement) {
    const style = getComputedStyle(el);
    const overflow = vertical ? style.overflowY : style.overflowX;
    if (!/(auto|scroll)/.test(overflow)) continue;
    const size = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
    if (size <= 2) continue;
    const pos = vertical ? el.scrollTop : el.scrollLeft;
    if (delta > 0 ? pos < size - 1 : pos > 1) return true;
  }
  return false;
}


// Timer chime, synthesized with Web Audio so there's no asset. The context is made on the
// Start click so autoplay lets it play when the timer ends.
let timerChimeCtx: AudioContext | null = null;

const getTimerChimeCtx = (): AudioContext | null => {
  try {
    if (!timerChimeCtx) timerChimeCtx = new AudioContext();
    if (timerChimeCtx.state === "suspended") timerChimeCtx.resume().catch(() => {});
    return timerChimeCtx;
  } catch {
    return null;
  }
};

const playTimerChime = () => {
  const ctx = getTimerChimeCtx();
  if (!ctx) return;
  const start = ctx.currentTime + 0.02;
  const master = ctx.createGain();
  master.gain.value = 0.45;
  master.connect(ctx.destination);

  // Rising bell (A5, C#6, E6) with a quiet harmonic.
  const notes = [
    { freq: 880.0, at: 0 },
    { freq: 1108.73, at: 0.18 },
    { freq: 1318.51, at: 0.36 },
  ];
  notes.forEach(({ freq, at }) => {
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();
    const harmonicGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    harmonic.type = "sine";
    harmonic.frequency.value = freq * 2.01;
    harmonicGain.gain.value = 0.12;
    gain.gain.setValueAtTime(0.0001, start + at);
    gain.gain.exponentialRampToValueAtTime(0.32, start + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 1.4);
    osc.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(master);
    osc.start(start + at);
    harmonic.start(start + at);
    osc.stop(start + at + 1.5);
    harmonic.stop(start + at + 1.5);
  });
};

// Simple SVG icons
function WifiIcon({ enabled, connected }: { enabled: boolean; connected: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" opacity={!enabled ? 0.4 : connected ? 1 : 0.7}>
      <path d="M5 12.55a11 11 0 0 1 14.08 0" />
      <path d="M1.42 9a16 16 0 0 1 21.16 0" />
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
      <line x1="12" y1="20" x2="12.01" y2="20" />
    </svg>
  );
}

function TrayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="6" height="6" rx="1" />
      <rect x="15" y="3" width="6" height="6" rx="1" />
      <rect x="15" y="15" width="6" height="6" rx="1" />
      <rect x="3" y="15" width="6" height="6" rx="1" />
    </svg>
  );
}

function BatteryIcon({ charging, level, threshold = 20 }: { charging: boolean; level: number; threshold?: number }) {
  const percentage = Math.min(Math.max(level, 0), 100);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      position: 'relative',
      height: '14px',
      justifyContent: 'center'
    }}>
      <svg width="20" height="10" viewBox="0 0 20 10" fill="none">
        {/* Battery Shell - Centered at 9px within 20px width, ignoring the tip's offset */}
        <rect
          x="2" y="0.75" width="14" height="8.5" rx="2.4"
          stroke="currentColor" strokeOpacity={0.35} strokeWidth="1.1"
        />
        {/* Battery Tip */}
        <path
          d="M17.5 3.5V6.5"
          stroke="currentColor" strokeOpacity={0.35} strokeWidth="1.2" strokeLinecap="round"
        />
        {/* Fill */}
        <rect
          x="3.8" y="2.5"
          width={Math.max(0.5, (percentage / 100) * 10.4)}
          height="5" rx="1"
          fill={charging ? "#32D74B" : (percentage <= threshold ? "#FF453A" : "white")}
        />
      </svg>
      {/* Charging Bolt - Centered on the battery body */}
      {charging && (
        <div style={{
          position: 'absolute',
          top: '50%',
          left: '9px',
          transform: 'translate(-50%, -50%)',
          color: 'white',
          filter: 'drop-shadow(0px 0px 1.5px rgba(0,0,0,0.8))'
        }}>
          <svg width="7" height="10" viewBox="0 0 8 12" fill="currentColor">
            <path d="M4.5 0L0 7H3.5L2.5 12L8 5H4.5L5.5 0H4.5Z" />
          </svg>
        </div>
      )}
    </div>
  );
}

function GreenDownArrowIcon() {
  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: '18px',
      height: '18px',
      borderRadius: '50%',
      background: 'rgba(50, 215, 75, 0.15)',
      border: '1px solid rgba(50, 215, 75, 0.35)',
      boxShadow: '0 0 8px rgba(50, 215, 75, 0.25)',
      flexShrink: 0,
      verticalAlign: 'middle'
    }}>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#32D74B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <line x1="12" y1="4" x2="12" y2="16"></line>
        <polyline points="18 10 12 16 6 10"></polyline>
        <line x1="6" y1="20" x2="18" y2="20"></line>
      </svg>
    </div>
  );
}

export const Visualizer = memo(function Visualizer({ isPlaying, bars = 5, height = 20 }: { isPlaying: boolean; bars?: number; height?: number }) {
  const [audioData, setAudioData] = useState<number[]>(new Array(bars).fill(0.18));

  useEffect(() => {
    if (!isPlaying) {
      setAudioData(new Array(bars).fill(0.18));
      return;
    }

    const unlisten = listen<{ frequencies: number[] }>("audio-visualization", (event) => {
      // If we receive fewer frequencies than bars, repeat or interpolate
      // If more, slice
      let data = event.payload.frequencies;
      if (data.length > bars) data = data.slice(0, bars);
      while (data.length < bars) data.push(0.18);
      setAudioData(data);
    });

    return () => {
      unlisten.then(fn => fn());
    };
  }, [isPlaying, bars]);

  return (
    <div className="visualizer-horizontal" style={{ height: `${height}px`, width: `${bars * 6}px` }}>
      {audioData.map((value, i) => (
        <motion.div
          key={i}
          className="bar-horizontal"
          animate={{
            scaleY: isPlaying ? Math.max(0.2, value) : 0.1,
            opacity: isPlaying ? 0.95 : 0.5
          }}
          transition={{
            type: "spring",
            stiffness: 600,
            damping: 30,
            mass: 0.5
          }}
        />
      ))}
    </div>
  );
});

function UpdateActivity() {
  return (
    <div className="update-activity">
      <motion.div
        className="update-activity-glow"
        animate={{ opacity: [0.5, 1, 0.5], scale: [0.9, 1, 0.9] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#32D74B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 5v11" />
          <path d="M6 12l6 6 6-6" />
        </svg>
      </motion.div>
    </div>
  );
}

interface WifiStatus {
  enabled: boolean;
  connected: boolean;
  ssid?: string;
}

interface MediaInfo {
  title: string;
  artist: string;
  is_playing: boolean;
  has_media: boolean;
  artwork?: string[];
  position_ms?: number;
  duration_ms?: number;
  seek_enabled?: boolean;
  position_updated_at?: number;
}

const MARQUEE_SPEED = 30; // px/s — constant for all titles
const MARQUEE_MIN_DURATION = 5; // floor so short titles don't flicker

const TitleMarquee = ({ title }: { title: string }) => {
  const textRef = useRef<HTMLSpanElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [scrollDistance, setScrollDistance] = useState(0);
  const [scrollDuration, setScrollDuration] = useState(8);

  useEffect(() => {
    const check = () => {
      if (textRef.current && containerRef.current) {
        const textWidth = textRef.current.scrollWidth;
        const containerWidth = containerRef.current.clientWidth;
        const overflow = textWidth > containerWidth;
        setIsOverflowing(overflow);
        if (overflow) {
          const distance = textWidth - containerWidth;
          setScrollDistance(distance);
          setScrollDuration(Math.max(distance / MARQUEE_SPEED, MARQUEE_MIN_DURATION));
        }
      }
    };
    check();
    const observer = new ResizeObserver(check);
    if (containerRef.current) observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [title]);

  return (
    <div ref={containerRef} className="premium-title-wrap" style={{ width: '100%', overflow: 'hidden' }}>
      <span
        ref={textRef}
        className={`premium-title ${isOverflowing ? 'marquee' : ''}`}
        style={{
          '--scroll-distance': isOverflowing ? `-${scrollDistance}px` : undefined,
          '--scroll-duration': `${scrollDuration}s`,
        } as React.CSSProperties}
      >
        {title}
      </span>
    </div>
  );
};




function App() {
  useEffect(() => {
    return initTheme();
  }, []);

  const [time, setTime] = useState("");
  const [isHovered, setIsHovered] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [scale, setScale] = useState(() => parseFloat(localStorage.getItem("nook-scale") || "1.0"));
  const [timeFormat24h, setTimeFormat24h] = useState(() => localStorage.getItem("nook-time-format-24h") === "true");


  const [batteryLevel, setBatteryLevel] = useState(100);
  const [isCharging, setIsCharging] = useState(false);
  const [hasBattery, setHasBattery] = useState(true);
  const [showPowerPulse, setShowPowerPulse] = useState(false);
  const [showLowBatteryPulse, setShowLowBatteryPulse] = useState(false);
  const [lowBatteryThreshold, setLowBatteryThreshold] = useState(() => parseInt(localStorage.getItem("nook-low-battery-threshold") || "20"));
  const prevChargingRef = useRef<boolean | null>(null);
  const powerPulseTimeoutRef = useRef<any>(null);
  const lowBatteryPulseShownRef = useRef<boolean>(false);

  const [eventPeek, setEventPeek] = useState(false);
  const eventPeekTimeoutRef = useRef<any>(null);
  const updatePulseTimerRef = useRef<any>(null);
  const triggerEventPeek = useCallback((duration = 3000) => {
    setEventPeek(true);
    if (eventPeekTimeoutRef.current) clearTimeout(eventPeekTimeoutRef.current);
    eventPeekTimeoutRef.current = setTimeout(() => setEventPeek(false), duration);
  }, []);

  const [notchMode, setNotchMode] = useState(() => {
    const raw = localStorage.getItem("nook-notch-mode") || "fixed";
    if (raw === "auto-hide") return "smart";
    return raw;
  });


  useEffect(() => {
    if (hasBattery && isReady && prevChargingRef.current !== null && prevChargingRef.current !== isCharging) {
      setShowPowerPulse(true);
      if (notchMode === 'peek') triggerEventPeek(4000);
      if (powerPulseTimeoutRef.current) clearTimeout(powerPulseTimeoutRef.current);
      powerPulseTimeoutRef.current = setTimeout(() => {
        setShowPowerPulse(false);
      }, 4000);
    }
    prevChargingRef.current = isCharging;
  }, [isCharging, isReady, notchMode, triggerEventPeek, hasBattery]);

  useEffect(() => {
    // Trigger pulse when dropping below threshold while discharging
    if (hasBattery && isReady && batteryLevel <= lowBatteryThreshold && !isCharging && !lowBatteryPulseShownRef.current) {
      setShowLowBatteryPulse(true);
      if (notchMode === 'peek') triggerEventPeek(5000);
      lowBatteryPulseShownRef.current = true;
      setTimeout(() => setShowLowBatteryPulse(false), 5000);
    }

    // Reset the "shown" state if battery is charged or threshold is lowered
    if (isCharging || batteryLevel > lowBatteryThreshold) {
      lowBatteryPulseShownRef.current = false;
    }
  }, [batteryLevel, isCharging, lowBatteryThreshold, isReady, notchMode, triggerEventPeek, hasBattery]);

  // Weather state (managed by useWeather hook)

  // Media state
  const [isPlaying, setIsPlaying] = useState(false);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo>({
    title: "",
    artist: "",
    is_playing: false,
    has_media: false
  });
  const [albumArtUrl, setAlbumArtUrl] = useState<string | null>(null);
  const [albumArtKey, setAlbumArtKey] = useState(0);
  const [volume, setVolume] = useState(0.5);
  const [isMuted, setIsMuted] = useState(false);
  // Sliders show 0 while muted, like the overlay.
  const displayVolume = isMuted ? 0 : volume;
  // null until the first fetch so the pill doesn't flash a wrong default.
  const [wifiStatus, setWifiStatus] = useState<WifiStatus | null>(null);
  const wifiEnabled = wifiStatus?.enabled ?? false;
  const wifiConnected = wifiStatus?.connected ?? false;
  const [bluetoothEnabled, setBluetoothEnabled] = useState(true);
  const [connectedBtDevice, setConnectedBtDevice] = useState<string | null>(null);
  const [currentBrightness, setCurrentBrightness] = useState(50);

  // System metrics for status widgets
  const [cpuUsage, setCpuUsage] = useState(0);
  const [ramUsage, setRamUsage] = useState(0);
  const [diskSpace, setDiskSpace] = useState(0);
  const [netUpSpeed, setNetUpSpeed] = useState(0);
  const [netDownSpeed, setNetDownSpeed] = useState(0);
  const [statusWidgets, setStatusWidgets] = useState<WidgetConfig>({ left: ["weather"], right: ["battery"] });

  const [windowLabel, setWindowLabel] = useState<string>("main");
  useEffect(() => {
    try {
      setWindowLabel(getCurrentWebviewWindow().label);
    } catch {
      setWindowLabel('main');
    }
  }, []);
  const isNotchWindow = windowLabel === 'main' || windowLabel.startsWith('main-');

  // Update state
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [showUpdateIndicator, setShowUpdateIndicator] = useState(() => localStorage.getItem("nook-show-update-indicator") !== "false");
  const [showUpdatePulse, setShowUpdatePulse] = useState(false);

  useEffect(() => {
    if (windowLabel !== 'main') return;

    let unlisten: (() => void) | undefined;
    let disposed = false;

    listen<UpdateCheckResult>("update-available", (event) => {
      setUpdateAvailable(event.payload.available);
      if (!event.payload.available) {
        setShowUpdatePulse(false);
        if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
        return;
      }
      setShowUpdatePulse(true);
      if (notchMode === 'peek') triggerEventPeek(6000);
      if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
      updatePulseTimerRef.current = setTimeout(() => {
        setShowUpdatePulse(false);
      }, 6000);
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });

    invoke<UpdateCheckResult>("get_update_state")
      .then((state) => setUpdateAvailable(state.available))
      .catch((e) => console.error("Failed to read update state:", e));

    return () => {
      disposed = true;
      unlisten?.();
      if (updatePulseTimerRef.current) clearTimeout(updatePulseTimerRef.current);
      // The effect re-runs when notchMode changes; a cleared timer must not
      // leave the "Update Available" pulse stuck on screen.
      setShowUpdatePulse(false);
    };
  }, [windowLabel, notchMode, triggerEventPeek]);

  const [isVisible, setIsVisible] = useState(true);
  const [isImpacted, setIsImpacted] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [startupAnimating, setStartupAnimating] = useState(false);

  const [dockMode, setDockMode] = useState(() => {
    const raw = localStorage.getItem("nook-dock-mode") || "smart";
    if (raw === "auto-hide") return "smart";
    return raw;
  });
  const [dndActive, setDndActive] = useState(false);
  useEffect(() => {
    invoke<boolean>("get_do_not_disturb").then(setDndActive).catch(() => {});
  }, []);
  // Whether Spotlight should take keyboard focus as soon as it opens (hotkey /
  // button) rather than waiting for a click (carousel scroll).
  const [spotlightGrabFocus, setSpotlightGrabFocus] = useState(false);
  const [dockEnabled, setDockEnabled] = useState(() => localStorage.getItem("nook-dock-enabled") !== "false");
  const [isNotchHovered, setIsNotchHovered] = useState(false);

  const [isEdgeHovered, setIsEdgeHovered] = useState(false);
  const [isOverlapped, setIsOverlapped] = useState(false);
  const [interactionState, setInteractionState] = useState<'active' | 'grace' | 'none'>('none');
  const nookRef = useRef<HTMLDivElement>(null);
  const dockEnabledInitial = useRef(true);
  const dockModeInitial = useRef(true);
  const notchModeInitial = useRef(true);

  const isAnyInteraction = isHovered || isNotchHovered || isEdgeHovered;
  const isHidden = !startupAnimating && (
    (notchMode === 'smart' && isOverlapped && interactionState === 'none') ||
    (notchMode === 'peek' && interactionState === 'none' && !eventPeek)
  );

  useEffect(() => {
    if (isAnyInteraction) {
      setInteractionState('active');
    } else if (interactionState !== 'none') {
      setInteractionState('grace');
      const timer = setTimeout(() => setInteractionState('none'), 800);
      return () => clearTimeout(timer);
    }
  }, [isAnyInteraction]);

  useEffect(() => {
    if (isNotchWindow) {
      invoke('set_notch_hovered', { hovered: isNotchHovered }).catch(() => { });
    }
  }, [isNotchHovered, isNotchWindow]);

  // Tell the backend when the notch is hidden (smart/peek) so it stays click-through.
  useEffect(() => {
    if (isNotchWindow) {
      invoke('set_notch_hidden', { hidden: !isVisible || isHidden }).catch(() => { });
    }
  }, [isVisible, isHidden, isNotchWindow]);

  useEffect(() => {
    let lastSent = "";
    const updateRect = () => {
      if (nookRef.current && isNotchWindow) {
        const rect = nookRef.current.getBoundingClientRect();
        const next = {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        };
        const key = `${next.x},${next.y},${next.width},${next.height}`;
        if (key === lastSent) return;
        lastSent = key;
        invoke('update_notch_rect', { rect: next }).catch(() => { lastSent = ""; });
      }
    };

    updateRect();
    window.addEventListener('resize', updateRect);
    const observer = new ResizeObserver(updateRect);
    if (nookRef.current) observer.observe(nookRef.current);

    let rafId: number;
    const chaseStart = performance.now();
    const chase = () => {
      updateRect();
      if (performance.now() - chaseStart < 700) {
        rafId = requestAnimationFrame(chase);
      }
    };
    rafId = requestAnimationFrame(chase);

    const poll = setInterval(updateRect, 500);

    return () => {
      window.removeEventListener('resize', updateRect);
      observer.disconnect();
      clearInterval(poll);
      cancelAnimationFrame(rafId);
    };
  }, [isExpanded, isHidden, windowLabel, scale]);

  useEffect(() => {
    if (!windowLabel) return;

    // Only animate the main top-bar
    if (windowLabel !== 'main') {
      setIsReady(true);
      setIsImpacted(true);
      setIsExpanded(true);
      return;
    }

    const proceedWithStartup = () => {
      const checkVisibility = async () => {
        try {
          const win = getCurrentWebviewWindow();
          const visible = await win.isVisible();
          if (visible) {
            setStartupAnimating(true);
            setIsReady(true);
            setTimeout(() => {
              setIsImpacted(true);
              setIsExpanded(true);
            }, 240);
            setTimeout(() => setStartupAnimating(false), 1500);
            return true;
          }
        } catch (e) { }
        return false;
      };

      const interval = setInterval(async () => {
        if (await checkVisibility()) clearInterval(interval);
      }, 100);

      checkVisibility();
      return interval;
    };

    const DOCK_SYNC_DELAY_MS = 400;
    const waitForSplash = () => {
      let started = false;
      let interval: any;
      let syncTimer: any;
      const begin = () => {
        if (started) return;
        started = true;
        syncTimer = setTimeout(() => { interval = proceedWithStartup(); }, DOCK_SYNC_DELAY_MS);
      };
      const unlistenSplash = listen("splash-done", () => {
        begin();
        unlistenSplash.then(fn => fn());
      });
      const safetyTimer = setTimeout(() => {
        begin();
        unlistenSplash.then(fn => fn());
      }, 6000);
      return () => {
        clearTimeout(safetyTimer);
        clearTimeout(syncTimer);
        if (interval) clearInterval(interval);
        unlistenSplash.then(fn => fn());
      };
    };

    return waitForSplash();
  }, [windowLabel]);

  // Settings state
  const [settingsWeatherEnabled, setSettingsWeatherEnabled] = useState(() => localStorage.getItem("nook-weather-enabled") !== "false");
  const [settingsCalendarEnabled, setSettingsCalendarEnabled] = useState(() => localStorage.getItem("nook-calendar-enabled") !== "false");
  const [settingsTimerEnabled, setSettingsTimerEnabled] = useState(
    () => (localStorage.getItem("nook-timer-enabled") ?? localStorage.getItem("nook-calendar-enabled")) !== "false",
  );
  const [settingsTimerSoundEnabled, setSettingsTimerSoundEnabled] = useState(
    () => localStorage.getItem("nook-timer-sound-enabled") !== "false",
  );
  const [settingsStopwatchEnabled, setSettingsStopwatchEnabled] = useState(
    () => (localStorage.getItem("nook-stopwatch-enabled") ?? localStorage.getItem("nook-calendar-enabled")) !== "false",
  );
  const showClockColumn = settingsTimerEnabled || settingsStopwatchEnabled;
  const productivityEnabled = settingsCalendarEnabled || showClockColumn;
  const [settingsMusicModeEnabled, setSettingsMusicModeEnabled] = useState(() => localStorage.getItem("nook-music-mode-enabled") !== "false");
  const [settingsMusicCompactNotch, setSettingsMusicCompactNotch] = useState(() => localStorage.getItem("nook-music-compact-notch") !== "false");
  const [settingsVisualizerEnabled, setSettingsVisualizerEnabled] = useState(() => localStorage.getItem("nook-visualizer-enabled") !== "false");
  const [settingsAlbumArtEnabled, setSettingsAlbumArtEnabled] = useState(() => localStorage.getItem("nook-media-album-art-enabled") !== "false");
  const [settingsAmbienceEnabled, setSettingsAmbienceEnabled] = useState(() => localStorage.getItem("nook-media-ambience-enabled") !== "false");
  const [settingsCompactGlowEnabled, setSettingsCompactGlowEnabled] = useState(() => localStorage.getItem("nook-media-compact-glow-enabled") !== "false");
  const [settingsCornersEnabled, setSettingsCornersEnabled] = useState(() => localStorage.getItem("nook-corners-enabled") === "true");
  const [mediaLayout, setMediaLayout] = useState<'classic' | 'compact'>(() => (localStorage.getItem("nook-media-layout") as 'classic' | 'compact') || 'compact');
  const [compactVolumeExpanded, setCompactVolumeExpanded] = useState(false);
  const [compactLyricsOpen, setCompactLyricsOpen] = useState(false);
  const [classicLyricsOpen, setClassicLyricsOpen] = useState(false);
  const [settingsMascotEyesEnabled, setSettingsMascotEyesEnabled] = useState(() => localStorage.getItem("nook-mascot-eyes-enabled") === "true");

  // Weather hook
  const { temperature, weatherCondition, weatherIcon: WeatherIcon, cityName, tempUnit } = useWeather(settingsWeatherEnabled);

  const refreshNotchMode = () => {
    invoke<string>('get_notch_mode_for_window').then(setNotchMode).catch(() => {});
  };

  useEffect(() => {
    const unlisten = listen("monitors-changed", refreshNotchMode);
    return () => { unlisten.then(f => f()); };
  }, []);

  useEffect(() => {
    if (!windowLabel) return;

    invoke("load_settings").then((settings: any) => {
      const getVal = (key: string, fallback: string | null = null) => {
        const val = settings[key];
        if (val !== undefined && val !== null) return String(val);
        const local = localStorage.getItem(key);
        if (local !== null) return local;
        return fallback;
      };

      setSettingsWeatherEnabled(getVal("nook-weather-enabled", "true") !== "false");
      setSettingsCalendarEnabled(getVal("nook-calendar-enabled", "true") !== "false");
      setSettingsTimerEnabled((getVal("nook-timer-enabled") ?? getVal("nook-calendar-enabled", "true")) !== "false");
      setSettingsTimerSoundEnabled(getVal("nook-timer-sound-enabled", "true") !== "false");
      setSettingsStopwatchEnabled((getVal("nook-stopwatch-enabled") ?? getVal("nook-calendar-enabled", "true")) !== "false");
      setSettingsMusicModeEnabled(getVal("nook-music-mode-enabled", "true") !== "false");
      setSettingsMusicCompactNotch(getVal("nook-music-compact-notch", "true") !== "false");
      const viz = getVal("nook-media-visualizer-enabled") ?? getVal("nook-visualizer-enabled", "true");
      setSettingsVisualizerEnabled(viz !== "false");
      setSettingsAlbumArtEnabled(getVal("nook-media-album-art-enabled", "true") !== "false");
      setSettingsAmbienceEnabled(getVal("nook-media-ambience-enabled", "true") !== "false");
      setSettingsCompactGlowEnabled(getVal("nook-media-compact-glow-enabled", "true") !== "false");
      setSettingsCornersEnabled(getVal("nook-corners-enabled", "false") === "true");
      setSettingsMascotEyesEnabled(getVal("nook-mascot-eyes-enabled", "false") === "true");
      setTimeFormat24h(getVal("nook-time-format-24h") === "true");

      const thresholdStr = getVal("nook-low-battery-threshold", "20");
      if (thresholdStr) setLowBatteryThreshold(parseInt(thresholdStr as string));

      refreshNotchMode();

      if (windowLabel === 'main') {
        const firstRun = localStorage.getItem("nook-first-run") === null;
        if (firstRun) {
          import("@tauri-apps/plugin-autostart").then(({ enable, isEnabled }) => {
            isEnabled().then(enabled => {
              if (!enabled) enable().catch(() => { });
            });
          });
          localStorage.setItem("nook-first-run", "done");
        }
        const rawDockMode = getVal("nook-dock-mode", "smart") as string;
        const dockMode = rawDockMode === "auto-hide" ? "smart" : rawDockMode;
        const syncWindows = async () => {
          const dockEnabled = getVal("nook-dock-enabled", "true") === "true";
          const resolvedNotchMode = await invoke<string>('get_notch_mode_for_window').catch(() => "fixed");
          await Promise.all([
            dockEnabled ? invoke("init_dock", { mode: dockMode }) : Promise.resolve(),
            invoke("change_notch_mode", { mode: resolvedNotchMode }),
          ]);
          await invoke("sync_appbar");
        };

        const dockEnabled = getVal("nook-dock-enabled", "true") === "true";
        const runDockInit = () => {
          // 1. Snappy initial sync
          setTimeout(syncWindows, 400);
          // 2. Safety-net dock retry
          if (dockEnabled) {
            setTimeout(() => invoke("init_dock", { mode: dockMode }).catch(() => {}), 1500);
          }
          // 3. Layout corrections
          setTimeout(() => invoke("sync_appbar"), 1000);
          setTimeout(() => invoke("sync_appbar"), 2500);
          setTimeout(() => invoke("sync_appbar"), 5000);
        };

        const runDockInitAfterSplash = () => {
          let dockStarted = false;
          const unlistenDock = listen("splash-done", () => {
            if (dockStarted) return;
            dockStarted = true;
            runDockInit();
            unlistenDock.then(fn => fn());
          });
          setTimeout(() => {
            if (dockStarted) return;
            dockStarted = true;
            runDockInit();
            unlistenDock.then(fn => fn());
          }, 6000);
        };

        runDockInitAfterSplash();
      }

      const scaleVal = getVal("nook-scale");
      if (scaleVal !== null) setScale(parseFloat(scaleVal));

      const widgetsVal = getVal("nook-status-widgets");
      if (widgetsVal) {
        try {
          const parsed = JSON.parse(widgetsVal);
          if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
            setStatusWidgets(parsed);
          }
        } catch {}
      }
    }).catch(console.error);
  }, [windowLabel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Disable context menu globally
    const preventContext = (e: MouseEvent) => e.preventDefault();
    document.addEventListener('contextmenu', preventContext);

    const unlistenVisibility = listen<boolean>("visibility-change", (event) => {
      setIsVisible(event.payload);
    });

    // Only this notch's events, the other monitor's notch shouldn't react.
    const thisWindow = getCurrentWebviewWindow();

    const unlistenNotchOverlap = thisWindow.listen<boolean>("notch-overlap", (event) => {
      setIsOverlapped(event.payload);
    });

    const unlistenNotchEdgeHover = thisWindow.listen<boolean>("notch-edge-hover", (event) => {
      setIsEdgeHovered(event.payload);
    });

    const unlistenSettingsReset = listen("settings-reset", () => {
      localStorage.clear();
      window.location.reload();
    });

    return () => {
      unlistenVisibility.then(f => f());
      unlistenNotchOverlap.then(f => f());
      unlistenNotchEdgeHover.then(f => f());
      unlistenSettingsReset.then(f => f());
      document.removeEventListener('contextmenu', preventContext);
    };
  }, [windowLabel]);

  // Settings sync — consolidated dispatch for all settings events
  useSettingsSync(
    {
      "nook-weather-enabled": setSettingsWeatherEnabled,
      "nook-calendar-enabled": setSettingsCalendarEnabled,
      "nook-timer-enabled": setSettingsTimerEnabled,
      "nook-timer-sound-enabled": setSettingsTimerSoundEnabled,
      "nook-stopwatch-enabled": setSettingsStopwatchEnabled,
      "nook-music-mode-enabled": setSettingsMusicModeEnabled,
      "nook-music-compact-notch": setSettingsMusicCompactNotch,
      "nook-media-visualizer-enabled": setSettingsVisualizerEnabled,
      "nook-visualizer-enabled": setSettingsVisualizerEnabled,
      "nook-media-album-art-enabled": setSettingsAlbumArtEnabled,
      "nook-media-ambience-enabled": setSettingsAmbienceEnabled,
      "nook-media-compact-glow-enabled": setSettingsCompactGlowEnabled,
      "nook-media-layout": setMediaLayout,
      "nook-corners-enabled": setSettingsCornersEnabled,
      "nook-scale": setScale,
      "nook-low-battery-threshold": setLowBatteryThreshold,
      "nook-dock-enabled": setDockEnabled,
      "nook-dock-mode": setDockMode,
      "nook-notch-mode": refreshNotchMode,
      "nook-notch-mode-by-monitor": refreshNotchMode,
      "nook-notch-monitor-mode": refreshNotchMode,
      "nook-notch-monitor-id": refreshNotchMode,
      "nook-status-widgets": (value) => {
        try {
          const parsed = JSON.parse(value);
          if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
            setStatusWidgets(parsed);
          }
        } catch {}
      },
      "nook-show-update-indicator": (value) => setShowUpdateIndicator(String(value) === "true"),
      "nook-time-format-24h": setTimeFormat24h,
    },
    [windowLabel]
  );

  // Side effects: dock-enabled (skip first render — startup code handles initial state)
  useEffect(() => {
    if (windowLabel !== 'main') return;
    if (dockEnabledInitial.current) { dockEnabledInitial.current = false; return; }
    if (dockEnabled) {
      invoke("init_dock", { mode: localStorage.getItem("nook-dock-mode") || "smart" });
    } else {
      invoke("toggle_dock", { enable: false });
    }
    setTimeout(() => invoke("sync_appbar"), 200);
  }, [dockEnabled, windowLabel]);

  // Side effects: dock-mode (skip first render)
  useEffect(() => {
    if (windowLabel !== 'main') return;
    if (dockModeInitial.current) { dockModeInitial.current = false; return; }
    invoke("change_dock_mode", { mode: dockMode });
    setTimeout(() => invoke("sync_appbar"), 200);
  }, [dockMode, windowLabel]);

  // Side effects: notch-mode (skip first render)
  useEffect(() => {
    if (windowLabel !== 'main') return;
    if (notchModeInitial.current) { notchModeInitial.current = false; return; }
    invoke("change_notch_mode", { mode: notchMode });
  }, [notchMode, windowLabel]);

  const [nookMode, setNookMode] = useState<NookMode>('status');
  const isPanelMode = PANEL_MODES.has(nookMode);
  const focus = useFocusSession();
  const [enabledPanels, setEnabledPanels] = useState(() => new Set<string>(OPTIONAL_PANELS.filter(panelEnabled)));
  useSettingsSync(Object.fromEntries(OPTIONAL_PANELS.map(p => [`nook-panel-${p}-enabled`, (v: unknown) => {
    setEnabledPanels(prev => {
      const next = new Set(prev);
      if (v === false || v === 'false') next.delete(p); else next.add(p);
      return next;
    });
  }])));
  const notchPinnedRef = useRef(false);
  const setNotchPinned = useCallback((pinned: boolean) => {
    notchPinnedRef.current = pinned;
  }, []);
  const [isDraggingOverNotch, setIsDraggingOverNotch] = useState(false);

  // Native OLE drop target (src-tauri/src/shelf.rs) for the primary notch: it
  // reports real file paths. Enter opens the shelf; FileShelf handles the drop.
  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    const keep = (p: Promise<() => void>) => p.then((fn) => (disposed ? fn() : unlisteners.push(fn)));
    keep(listen('shelf-drag-enter', () => {
      setIsDraggingOverNotch(true);
      setNookMode('shelf');
      setIsHovered(true);
    }));
    keep(listen('shelf-drag-leave', () => setIsDraggingOverNotch(false)));
    keep(listen('shelf-drag-drop', () => {
      setIsDraggingOverNotch(false);
      setNookMode('shelf');
    }));
    invoke('setup_shelf_drop').catch(() => {});
    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, []);
  const caldav = useCaldav();

  // Listen for file drag-and-drop globally to morph notch into Drop Zone
  useEffect(() => {
    let dragCounter = 0;

    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounter++;
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
        setIsDraggingOverNotch(true);
        setNookMode('shelf');
        setIsHovered(true);
      }
    };

    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        setIsDraggingOverNotch(false);
      }
    };

    const handleDrop = () => {
      dragCounter = 0;
      setIsDraggingOverNotch(false);
    };

    const handleDragEnd = () => {
      dragCounter = 0;
      setIsDraggingOverNotch(false);
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);
    window.addEventListener('dragend', handleDragEnd);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
      window.removeEventListener('dragend', handleDragEnd);
    };
  }, []);

  // Window height is now kept constant to prevent rendering layout lag and sharp corners

  const wheelAccumRef = useRef(0);
  // A panel switch locks the wheel until the gesture ends (no events for
  // GESTURE_IDLE_MS), so trackpad inertia can't skip past several panels.
  // A long continuous spin still steps again after GESTURE_MAX_MS.
  const wheelLockRef = useRef<{ started: number; idleUntil: number } | null>(null);
  const WHEEL_STEP_THRESHOLD = 40;
  const GESTURE_IDLE_MS = 170;
  // Mouse wheels send big discrete steps; while one keeps spinning, step again
  // at this pace. Trackpads (small deltas) only step again once the gesture,
  // including its inertia, has fully stopped.
  const WHEEL_REPEAT_MS = 380;
  const lastWheelSwitchRef = useRef(0);

  const handleWheel = (e: React.WheelEvent) => {
    const target = e.target as HTMLElement;

    // Ensure notch stays expanded while user is actively scrolling on it
    if (!isHovered) setIsHovered(true);

    // Scrolling while lyrics are open exits lyrics mode back to player unless scrolling the lyrics list itself
    if (compactLyricsOpen) {
      if (!target.closest('.synced-lyrics-list')) {
        const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (Math.abs(delta) >= 8) {
          handleCompactLyricsChange(false);
          return;
        }
      }
    }

    // Scroll lists, notes, results, shelf cards… before switching panels.
    // Shift+wheel scrolls sideways, as everywhere else in Windows.
    const dx = e.shiftKey ? e.deltaY : e.deltaX;
    const dy = e.shiftKey ? 0 : e.deltaY;
    if (scrollsInside(target, e.currentTarget, dx, dy)) {
      wheelAccumRef.current = 0;
      return;
    }

    // Scrolling inside Wi-Fi or Bluetooth subpanel returns to command-center
    if (nookMode === 'wifi' || nookMode === 'bluetooth') {
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(delta) >= 12) {
        setNookMode('command-center');
        return;
      }
    }

    // Areas that use the wheel themselves (calendar paging, timer dials, lyrics, quick panels).
    if (
      target.closest('.calendar-grid') ||
      target.closest('.timer-column') ||
      target.closest('.synced-lyrics-container') ||
      target.closest('.qp') ||
      target.closest('.qp-list') ||
      target.closest('.qp-body')
    ) {
      return;
    }

    // Use dominant axis for smooth detection on both vertical mouse wheels and trackpads
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(delta) < 2) return; // Ignore near-zero sensor noise

    const now = performance.now();
    const lock = wheelLockRef.current;
    if (lock) {
      const discreteWheel = Math.abs(delta) >= 50;
      const gestureOngoing = now < lock.idleUntil;
      if (gestureOngoing && !(discreteWheel && now - lock.started >= WHEEL_REPEAT_MS)) {
        lock.idleUntil = now + GESTURE_IDLE_MS; // same gesture (or its inertia) still going
        return;
      }
      wheelLockRef.current = null;
      wheelAccumRef.current = 0;
    }

    wheelAccumRef.current += delta;
    if (Math.abs(wheelAccumRef.current) < WHEEL_STEP_THRESHOLD) return;
    const direction = wheelAccumRef.current > 0 ? 1 : -1;
    wheelAccumRef.current = 0;
    wheelLockRef.current = { started: now, idleUntil: now + GESTURE_IDLE_MS };
    lastWheelSwitchRef.current = now;

    // Order lives in notchModes.ts (CAROUSEL_ORDER); this only filters what's available.
    const availableModes = carouselModes({
      hasMusic: settingsMusicModeEnabled && mediaInfo.has_media,
      hasCalendar: productivityEnabled,
      enabledPanels,
    });

    let currentIndex = (availableModes as string[]).indexOf(nookMode);
    if (currentIndex === -1) {
      currentIndex = availableModes.indexOf('command-center');
      if (currentIndex === -1) currentIndex = 0;
    }

    const nextIndex = (currentIndex + direction + availableModes.length) % availableModes.length;
    const nextMode = availableModes[nextIndex];
    manualMusicRef.current = nextMode === 'music';
    // Scrolling past Spotlight shouldn't steal the foreground; SpotlightBar
    // takes keyboard focus on click and releases it when it unmounts.
    setSpotlightGrabFocus(false);
    setNookMode(nextMode);
  };



  // Timer state
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [isCompactTimerVisible, setIsCompactTimerVisible] = useState(false);
  const [isTimerFinished, setIsTimerFinished] = useState(false);
  const timerIntervalRef = useRef<any>(null);

  const formatTimerTime = (totalSeconds: number) => {
    const mins = Math.floor(Math.abs(totalSeconds) / 60);
    const secs = Math.abs(totalSeconds) % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const startTimerSeconds = (seconds: number) => {
    if (!(seconds > 0)) return; // A 0:00 timer would "finish" instantly and chime.
    // Unlock audio on this click so the chime can play later.
    getTimerChimeCtx();
    setTimerSeconds(seconds);
    setIsTimerRunning(true);
    setIsTimerFinished(false);
  };

  const toggleTimer = () => {
    if (!isTimerRunning && timerSeconds <= 0) return;
    if (!isTimerRunning) getTimerChimeCtx();
    setIsTimerRunning(!isTimerRunning);
  };
  const resetTimer = () => {
    setIsTimerRunning(false);
    setTimerSeconds(0);
    setIsTimerFinished(false);
  };

  const stopwatch = useStopwatch();

  useEffect(() => {
    if (!settingsTimerEnabled) resetTimer();
  }, [settingsTimerEnabled]);

  useEffect(() => {
    if (!settingsStopwatchEnabled) stopwatch.reset();
  }, [settingsStopwatchEnabled]);

  useEffect(() => {
    if (isTimerRunning && timerSeconds > 0) {
      timerIntervalRef.current = setInterval(() => {
        setTimerSeconds(s => s - 1);
      }, 1000);
    } else if (isTimerRunning && timerSeconds === 0) {
      setIsTimerRunning(false);
      setIsTimerFinished(true);
    }
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [isTimerRunning, timerSeconds === 0]);

  // On finish: chime, and peek the notch.
  const prevTimerFinishedRef = useRef(false);
  useEffect(() => {
    if (isTimerFinished && !prevTimerFinishedRef.current) {
      if (settingsTimerSoundEnabled) playTimerChime();
      if (notchMode === 'peek') triggerEventPeek(6000);
    }
    prevTimerFinishedRef.current = isTimerFinished;
  }, [isTimerFinished, settingsTimerSoundEnabled, notchMode, triggerEventPeek]);

  const lastTrackRef = useRef<string | null>(null);
  const lastPlayingRef = useRef<boolean>(false);
  const manualMusicRef = useRef<boolean>(false);

  // Auto-switch to music mode only when a *new* track starts while playing,
  // or when playback transitions from paused to playing.
  useEffect(() => {
    const isNewTrackWhilePlaying = mediaInfo.title !== lastTrackRef.current && isPlaying;
    const justStartedPlaying = isPlaying && !lastPlayingRef.current;

    // Peek notch on media events (play start or track change)
    if (notchMode === 'peek' && (isNewTrackWhilePlaying || justStartedPlaying)) {
      triggerEventPeek(3000);
    }

    // Only auto-switch if music mode is enabled
    if (settingsMusicModeEnabled && mediaInfo.has_media && isPlaying && nookMode !== 'calendar' && (isNewTrackWhilePlaying || justStartedPlaying)) {
      // Switch if compact notch display is enabled OR we are hovered
      if (settingsMusicCompactNotch || isHovered) {
        manualMusicRef.current = false;
        setNookMode('music');
      }
    }

    lastTrackRef.current = mediaInfo.title;
    lastPlayingRef.current = isPlaying;
  }, [mediaInfo.has_media, isPlaying, mediaInfo.title, settingsMusicModeEnabled, settingsMusicCompactNotch, isHovered, nookMode, notchMode, triggerEventPeek]);

  // Auto-switch back from music if music stops for 5 seconds
  // Skip if user manually scrolled to music mode
  useEffect(() => {
    let timer: any;
    if (!isPlaying && nookMode === 'music' && !manualMusicRef.current) {
      timer = setTimeout(() => {
        setNookMode('status');
      }, 5000);
    }
    return () => clearTimeout(timer);
  }, [isPlaying, nookMode]);

  useEffect(() => {
    if (!productivityEnabled && nookMode === 'calendar') {
      setNookMode('status');
    }
  }, [productivityEnabled, nookMode]);

  useEffect(() => {
    if (!settingsMusicModeEnabled && nookMode === 'music') {
      setNookMode('status');
    }
  }, [settingsMusicModeEnabled, nookMode]);

  useEffect(() => {
    if (!settingsMusicCompactNotch && nookMode === 'music' && !isHovered) {
      setNookMode('status');
    }
  }, [settingsMusicCompactNotch, nookMode, isHovered]);

  useEffect(() => {
    if (settingsMusicModeEnabled && settingsMusicCompactNotch && mediaInfo.has_media && isPlaying && nookMode === 'status' && !isHovered) {
      setNookMode('music');
    }
  }, [settingsMusicModeEnabled, settingsMusicCompactNotch, mediaInfo.has_media, isPlaying, nookMode, isHovered]);

  // Update time
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(
        now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          hour12: !timeFormat24h,
        })
      );
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);

    // Toggle compact timer view every 5 seconds if running
    let timerToggleInterval: any;
    if ((isTimerRunning || stopwatch.running) && nookMode !== 'calendar') {
      timerToggleInterval = setInterval(() => {
        setIsCompactTimerVisible(prev => !prev);
      }, 5000);
    } else {
      setIsCompactTimerVisible(false);
    }

    return () => {
      clearInterval(interval);
      if (timerToggleInterval) clearInterval(timerToggleInterval);
    };
  }, [isTimerRunning, stopwatch.running, nookMode, timeFormat24h]);

  // Battery API
  useEffect(() => {
    let battery: any = null;
    let disposed = false;
    const updateBattery = () => {
      if (!battery || disposed) return;
      setBatteryLevel(Math.round(battery.level * 100));
      setIsCharging(battery.charging);
    };

    (navigator as any).getBattery?.()
      .then((b: any) => {
        if (disposed) return;
        battery = b;
        updateBattery();
        battery.addEventListener("levelchange", updateBattery);
        battery.addEventListener("chargingchange", updateBattery);
      })
      .catch(() => { /* Battery API not supported */ });

    return () => {
      disposed = true;
      battery?.removeEventListener("levelchange", updateBattery);
      battery?.removeEventListener("chargingchange", updateBattery);
    };
  }, []);

  // Listen for Volume Changes
  useEffect(() => {
    const unlisten = listen<{ volume: number; is_muted: boolean }>("volume-change", (event) => {
      setVolume(event.payload.volume);
      setIsMuted(event.payload.is_muted);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  // Wi-Fi has three states (off, on, connected) and the radio state can't tell them apart.
  // Returns false so startup can retry.
  const refreshWifiStatus = useCallback(async (): Promise<boolean> => {
    try {
      setWifiStatus(await invoke<WifiStatus>("get_wifi_status"));
      return true;
    } catch {
      return false;
    }
  }, []);

  // Seed the Wi-Fi pill. The first call can fail while the WLAN service is starting, so retry.
  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const initializeWifiStatus = async (attempt: number) => {
      const loaded = await refreshWifiStatus();
      if (!loaded && !cancelled && attempt < 3) {
        retryTimer = setTimeout(() => void initializeWifiStatus(attempt + 1), (attempt + 1) * 1000);
      }
    };
    void initializeWifiStatus(0);
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [refreshWifiStatus]);

  // Keep Wi-Fi fresh while the command center is open (keyboard toggle, Windows quick settings).
  useEffect(() => {
    if (nookMode !== 'command-center') return;
    void refreshWifiStatus();
    const interval = setInterval(() => void refreshWifiStatus(), 5000);
    return () => clearInterval(interval);
  }, [nookMode, refreshWifiStatus]);

  // Load bluetooth/volume/brightness state on mount
  useEffect(() => {
    void refreshBluetoothStatus();
    invoke<boolean>("has_battery").then(setHasBattery).catch(() => { });
    invoke<{ volume: number; is_muted: boolean }>("get_volume_state")
      .then((state) => { setVolume(state.volume); setIsMuted(state.is_muted); })
      .catch(() => { });
    invoke<number>("get_brightness").then(setCurrentBrightness).catch(() => { });
  }, []);

  // Poll system metrics for status widgets
  useEffect(() => {
    const fetchMetrics = () => {
      invoke<number>("get_cpu_usage").then(setCpuUsage).catch((e) => console.warn("CPU:", e));
      invoke<number>("get_ram_usage").then(setRamUsage).catch((e) => console.warn("RAM:", e));
      invoke<number>("get_disk_space").then(setDiskSpace).catch((e) => console.warn("Disk:", e));
      invoke<[number, number]>("get_network_speed").then(([up, down]) => {
        setNetUpSpeed(up);
        setNetDownSpeed(down);
      }).catch(() => {});
    };
    fetchMetrics();
    const interval = setInterval(fetchMetrics, 3000);
    return () => clearInterval(interval);
  }, []);

  // Listen for brightness changes
  useEffect(() => {
    const unlisten = listen<{ brightness: number }>("brightness-change", (event) => {
      setCurrentBrightness(event.payload.brightness);
    });
    return () => { unlisten.then(fn => fn()); };
  }, []);

  // Native Windows Media Controls - Listen for updates from background worker
  useEffect(() => {
    const unlisten = listen<MediaInfo>("media-update", (event) => {
      const info = event.payload;
      if (!info) return;

      setMediaInfo(prev => {
        // Find if artwork changed by checking the first element
        const prevArt = prev.artwork?.[0];
        const nextArt = info.artwork?.[0];
        const artChanged = prevArt !== nextArt;

        if (prev.title === info.title &&
          prev.artist === info.artist &&
          prev.is_playing === info.is_playing &&
          prev.has_media === info.has_media &&
          !artChanged &&
          prev.position_ms === info.position_ms &&
          prev.duration_ms === info.duration_ms) {
          return prev;
        }

        // Update playing state separately for the hook triggers
        setIsPlaying(info.is_playing);

        if (info.artwork && info.artwork.length > 0) {
          const newArt = info.artwork[0];
          setAlbumArtUrl(prev => {
            if (prev !== newArt) {
              setAlbumArtKey(k => k + 1);
              return newArt;
            }
            return prev;
          });
        } else {
          setAlbumArtUrl(null);
        }

        return info;
      });
    });

    return () => {
      unlisten.then(fn => fn());
    };
  }, []);

  // Media controls via Tauri commands
  /* Unused saveAndBroadcast removed to fix TS build error */
  const togglePlayPause = useCallback(async () => {
    try {
      await invoke("media_play_pause");
      setIsPlaying(prev => !prev);
    } catch (e) {
      console.warn("Failed to toggle system play/pause, toggling local playback:", e);
      setIsPlaying(prev => !prev);
    }
  }, []);


  const skipNext = useCallback(async () => {
    try {
      await invoke("media_next");
    } catch (e) {
      console.error("Failed to skip next:", e);
    }
  }, []);

  const skipPrevious = useCallback(async () => {
    try {
      await invoke("media_previous");
    } catch (e) {
      console.error("Failed to skip previous:", e);
    }
  }, []);

  // Slide-push animation for prev/next buttons
  const prevFront = useAnimation();
  const prevBack = useAnimation();
  const nextFront = useAnimation();
  const nextBack = useAnimation();

  const animatePrev = useCallback(async () => {
    prevFront.set({ x: 0 });
    prevBack.set({ x: 30 });
    prevFront.start({ x: -30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    await prevBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    skipPrevious();
  }, [skipPrevious, prevFront, prevBack]);

  const animateNext = useCallback(async () => {
    nextFront.set({ x: 0 });
    nextBack.set({ x: -30 });
    nextFront.start({ x: 30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    await nextBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
    skipNext();
  }, [skipNext, nextFront, nextBack]);

  const sendVolume = useTrailingThrottle((newVol: number) => {
    invoke("set_volume", { volume: newVol }).catch(() => {});
  }, 50);

  const handleVolumeChange = useCallback((newVol: number) => {
    setVolume(newVol);
    // set_volume unmutes for any non-zero level.
    setIsMuted(newVol === 0);
    sendVolume(newVol);
  }, [sendVolume]);




  // WiFi toggle
  const toggleWifi = useCallback(async () => {
    const previous = wifiStatus;
    const newState = !(previous?.enabled ?? false);
    setWifiStatus({ enabled: newState, connected: newState ? (previous?.connected ?? false) : false });
    try {
      await invoke("set_wifi_state", { enabled: newState });
      // The radio and association take a moment to settle.
      setTimeout(() => void refreshWifiStatus(), 800);
    } catch (e) {
      setWifiStatus(previous);
      console.error("Failed to toggle WiFi:", e);
    }
  }, [wifiStatus, refreshWifiStatus]);

  const refreshBluetoothStatus = useCallback(async () => {
    try {
      const state = await invoke<boolean>("get_bluetooth_state");
      setBluetoothEnabled(state);
      if (state) {
        const devices = await invoke<Array<{ name: string; connected: boolean }>>("bluetooth_list_devices");
        const active = devices.find(d => d.connected);
        setConnectedBtDevice(active ? active.name : null);
      } else {
        setConnectedBtDevice(null);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void refreshBluetoothStatus();
    const unlisten = listen("bluetooth-changed", () => {
      void refreshBluetoothStatus();
    });
    return () => {
      unlisten.then(f => f());
    };
  }, [refreshBluetoothStatus]);

  // Bluetooth toggle
  const toggleBluetooth = useCallback(async () => {
    const newState = !bluetoothEnabled;
    setBluetoothEnabled(newState);
    try {
      await invoke("set_bluetooth_state", { enabled: newState });
      setTimeout(() => void refreshBluetoothStatus(), 600);
      setTimeout(() => void refreshBluetoothStatus(), 2000);
    } catch (e) {
      setBluetoothEnabled(!newState);
      console.error("Failed to toggle Bluetooth:", e);
    }
  }, [bluetoothEnabled, refreshBluetoothStatus]);



  // Brightness change with throttling
  const sendBrightness = useTrailingThrottle((newVal: number) => {
    invoke("set_brightness", { brightness: newVal }).catch(() => {});
  }, 50);

  const handleBrightnessChange = useCallback((newVal: number) => {
    setCurrentBrightness(newVal);
    sendBrightness(newVal);
  }, [sendBrightness]);

  const openSettingsWindow = useCallback(async () => {
    try {
      await invoke("open_settings_window");
    } catch (e) {
      console.error("Failed to open settings window:", e);
    }
  }, []);

  const handleWifiRightClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setNookMode("wifi");
  }, []);

  const toggleDockModeSetting = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!dockEnabled) {
      setDockEnabled(true);
      localStorage.setItem("nook-dock-enabled", "true");
      invoke("save_setting", { key: "nook-dock-enabled", value: "true" }).catch(console.error);
      invoke("toggle_dock", { enable: true }).catch(console.error);
      return;
    }
    const nextMode = dockMode === "fixed" ? "smart" : dockMode === "smart" ? "peek" : "fixed";
    setDockMode(nextMode);
    localStorage.setItem("nook-dock-mode", nextMode);
    invoke("save_setting", { key: "nook-dock-mode", value: nextMode }).catch(console.error);
    try {
      await invoke("change_dock_mode", { mode: nextMode });
    } catch (err) {
      console.error("Failed to change dock mode:", err);
    }
  }, [dockMode, dockEnabled]);

  const toggleNotchModeSetting = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMode = notchMode === "fixed" ? "smart" : notchMode === "smart" ? "peek" : "fixed";
    setNotchMode(nextMode);
    try {
      await invoke("set_notch_mode_for_window", { mode: nextMode });
      await invoke("change_notch_mode", { mode: nextMode });
    } catch (err) {
      console.error("Failed to change notch mode:", err);
    }
  }, [notchMode]);

  const handleBluetoothRightClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setNookMode("bluetooth");
  }, []);



  const toggleCalendarMode = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTimerFinished) {
      resetTimer();
      return;
    }
    if (!productivityEnabled) return;

    setNookMode(prev => {
      if (prev === 'calendar') {
        // Return to music mode if media is present and playing and music mode is enabled, otherwise status
        return (settingsMusicModeEnabled && mediaInfo.has_media && isPlaying) ? 'music' : 'status';
      }
      return 'calendar';
    });
  };

  // Render a status widget by ID
  const renderStatusWidget = (id: string) => {
    switch (id) {
      case "weather":
        if (!settingsWeatherEnabled || temperature === null) return null;
        return (
          <div className="passive-feature" key="weather" data-tooltip={cityName ? `${weatherCondition} — ${cityName}` : weatherCondition}>
            <WeatherIcon size={12} strokeWidth={2.2} />
            <span className="label">{temperature}°{tempUnit === "fahrenheit" ? "F" : "C"}</span>
          </div>
        );
      case "battery":
        if (!hasBattery) return null;
        return (
          <div className="passive-feature" key="battery">
            <BatteryIcon charging={isCharging} level={batteryLevel} threshold={lowBatteryThreshold} />
            <span className="label">{batteryLevel}%</span>
          </div>
        );
      case "eyes":
        return (
          <div className="passive-feature" key="eyes" style={{ padding: '0 2px' }}>
            <NotchEyes size="compact" />
          </div>
        );
      case "todo":
        return (
          <div
            className="passive-feature"
            key="todo"
            onClick={(e) => {
              e.stopPropagation();
              setNookMode(prev => prev === 'todo' ? 'status' : 'todo');
            }}
            data-tooltip="To-Do List"
          >
            <CheckSquare size={12} strokeWidth={2} color="#22c55e" />
          </div>
        );
      case "cpu":
        return (
          <div className="passive-feature" key="cpu" data-tooltip="CPU Usage">
            <Cpu size={12} strokeWidth={2} />
            <span className="label">{cpuUsage}%</span>
          </div>
        );
      case "ram":
        return (
          <div className="passive-feature" key="ram" data-tooltip="RAM Usage">
            <MemoryStick size={12} strokeWidth={2} />
            <span className="label">{Math.round(ramUsage)}%</span>
          </div>
        );
      case "disk":
        return (
          <div className="passive-feature" key="disk" data-tooltip="Free Disk Space">
            <HardDrive size={12} strokeWidth={2} />
            <span className="label">{diskSpace}GB</span>
          </div>
        );
      case "net":
        return (
          <div className="passive-feature" key="net" data-tooltip="Network Speed">
            <ArrowUpDown size={12} strokeWidth={2} />
            <span className="label">↑{formatBytes(netUpSpeed)} ↓{formatBytes(netDownSpeed)}</span>
          </div>
        );
      default:
        return null;
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
  };

  // Music mode shows when media info is present or when lyrics are pinned open
  const isMusicMode = ((mediaInfo.has_media && nookMode === 'music') || compactLyricsOpen) && settingsMusicModeEnabled;

  // Calculate width dynamically based on enabled features
  const getDynamicWidth = () => {
    if (nookMode === 'spotlight') return 520;
    if (compactLyricsOpen) return 540;
    if (isCalendarMode) return settingsCalendarEnabled && showClockColumn ? 480 : settingsCalendarEnabled ? 310 : 270;
    // Wide enough for the full row of Command Center buttons.
    if (nookMode === 'command-center' && isHovered) return 480;
    if (nookMode === 'status' && isHovered) {
      const totalWidgets = statusWidgets.left.length + statusWidgets.right.length;
      return Math.min(200 + totalWidgets * 65, 460);
    }
    if (nookMode === 'todo' || nookMode === 'shelf' || nookMode === 'wifi' || nookMode === 'bluetooth') return 480;
    if (nookMode === 'clipboard' || nookMode === 'notes' || nookMode === 'focus' || nookMode === 'system') return 480;
    if (isMusicMode && (isHovered || compactLyricsOpen)) {
      return mediaLayout === 'compact' ? 300 : 340;
    }
    if ((showPowerPulse || showLowBatteryPulse || showUpdatePulse) && !isHovered) return 200;

    let w = 140;
    // Room for the focus ring + countdown beside the clock.
    if (focus.session && !isMusicMode) w += 62;
    if (isMusicMode) {
      w = 140;
      if (settingsVisualizerEnabled && isPlaying) w += 30;
      if (settingsAlbumArtEnabled) w += 30;

      if (isHovered) {
        w += 60;
      }
    }

    return w;
  };

  const getDynamicHeight = () => {
    if (!isExpanded || isHidden) {
      return isImpacted ? 28.9 : 44.2;
    }
    if (nookMode === 'spotlight') return 340;
    if (compactLyricsOpen) return 132;
    if (nookMode === 'calendar') return settingsCalendarEnabled ? (caldav.connected ? 350 : 310) : 262;
    if (nookMode === 'command-center') return isHovered ? 230 : 36;
    if (nookMode === 'status') return 36;
    if (nookMode === 'todo') return 310;
    if (nookMode === 'shelf') return 255;
    if (nookMode === 'clipboard' || nookMode === 'notes') return 310;
    if (nookMode === 'focus') return 256;
    if (nookMode === 'system') return 262;
    if (nookMode === 'wifi' || nookMode === 'bluetooth') return 340;
    if (isMusicMode && isHovered) {
      const hasProgressBar = (mediaInfo.duration_ms ?? 0) > 0;
      let h = mediaLayout === 'compact' ? (hasProgressBar ? 132 : 116) : 120;
      if (mediaLayout === 'compact') {
        if (compactVolumeExpanded) h += 36;
      }
      return h;
    }
    return 36;
  };

  const isCalendarMode = nookMode === 'calendar';

  // Closing the notch when the pointer leaves. Kept in a ref so deferred
  // checks always use the current mode.
  const collapseRef = useRef(() => {});
  collapseRef.current = () => {
    if (compactLyricsOpen || PANEL_MODES.has(nookMode) || notchPinnedRef.current) return;
    setIsHovered(false);
    const targetMode = mediaInfo.has_media && isPlaying && settingsMusicCompactNotch ? 'music' : 'status';
    if (nookMode === 'music' || nookMode === 'command-center' || nookMode === 'calendar' || nookMode === 'status') {
      setNookMode(targetMode);
    }
  };
  const pendingCollapseRef = useRef<(() => void) | null>(null);
  const deferCollapseUntilPointerMoves = () => {
    if (pendingCollapseRef.current) return;
    const check = () => {
      cancel();
      if (!nookRef.current?.matches(':hover')) collapseRef.current();
    };
    const timer = setTimeout(check, 2500);
    const cancel = () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', check);
      pendingCollapseRef.current = null;
    };
    window.addEventListener('pointermove', check);
    pendingCollapseRef.current = cancel;
  };
  useEffect(() => () => pendingCollapseRef.current?.(), []);

  // Close compact media player expansions when notch is unhovered or mode changes
  useEffect(() => {
    if (mediaLayout === 'compact') {
      setCompactVolumeExpanded(false);
    }
    setClassicLyricsOpen(false);
  }, [isHovered, mediaLayout, nookMode]);

  const handleCompactLyricsChange = useCallback((expanded: boolean) => {
    setCompactLyricsOpen(expanded);
    if (!expanded && !isNotchHovered) {
      setIsHovered(false);
      const targetMode = mediaInfo.has_media && isPlaying && settingsMusicCompactNotch ? 'music' : 'status';
      setNookMode(targetMode);
    }
  }, [isNotchHovered, mediaInfo.has_media, isPlaying, settingsMusicCompactNotch]);

  // Pressing Escape exits lyrics view or quick panels
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (compactLyricsOpen) {
          handleCompactLyricsChange(false);
        } else if (nookMode === 'spotlight') {
          setNookMode('status');
        } else if (nookMode === 'wifi' || nookMode === 'bluetooth') {
          setNookMode('command-center');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compactLyricsOpen, nookMode, handleCompactLyricsChange]);

  // Global hotkeys (configurable in Settings > General).
  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];
    const toggle = (mode: 'spotlight' | 'clipboard') => {
      setSpotlightGrabFocus(true);
      setNookMode(prev => (prev === mode ? 'status' : mode));
      setIsHovered(true);
    };
    for (const [event, mode] of [['toggle-spotlight', 'spotlight'], ['toggle-clipboard', 'clipboard']] as const) {
      listen(event, () => toggle(mode)).then(fn => {
        if (disposed) fn(); else unlisteners.push(fn);
      });
    }
    return () => { disposed = true; unlisteners.forEach(fn => fn()); };
  }, []);

  // Media stopped: close the lyrics view instead of leaving it open on stale data.
  useEffect(() => {
    if (!mediaInfo.has_media && compactLyricsOpen) handleCompactLyricsChange(false);
  }, [mediaInfo.has_media, compactLyricsOpen, handleCompactLyricsChange]);

  // Placeholder track only for development previews; real builds never show made-up media.
  const activeMediaInfo: MediaInfo = (mediaInfo.has_media && mediaInfo.title) || !import.meta.env.DEV ? mediaInfo : {
    title: mediaInfo.title || "Paper Sky",
    artist: mediaInfo.artist || "Lumen Coast - Summer Echoes",
    is_playing: isPlaying,
    has_media: true,
    duration_ms: mediaInfo.duration_ms || 256000,
    position_ms: mediaInfo.position_ms ?? 179000,
    seek_enabled: true,
  };

  return (
    <div className="screen" style={{ overflow: 'hidden' }}>
      {/* Screen Corners (Top) */}
      <AnimatePresence>
        {isVisible && settingsCornersEnabled && (
          <>
            <motion.div
              className="screen-corner top-left"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(10px)" }}
            />
            <motion.div
              className="screen-corner top-right"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, filter: "blur(10px)" }}
            />
          </>
        )}
      </AnimatePresence>

      <div style={{ zoom: scale, width: '100%', display: 'flex', justifyContent: 'center' }}>
        <motion.div
          ref={nookRef}
          className={`nook ${isHovered || compactLyricsOpen ? 'expanded' : ''} ${isImpacted ? 'is-impacted' : ''}`}
          data-mode={nookMode}
          onMouseEnter={() => setIsNotchHovered(true)}
        onMouseLeave={() => setIsNotchHovered(false)}
        onWheel={handleWheel}
        initial={{ y: 250, width: 30.6, height: 44.2, borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomLeftRadius: 18, borderBottomRightRadius: 18, scaleX: 1, scaleY: 1, opacity: 0 }}
        animate={{
          y: !isReady ? 250 : (isHidden ? -100 : 0),
          width: !isReady ? 34 : (isExpanded && !isHidden ? getDynamicWidth() : (isImpacted ? 39.1 : 30.6)),
          height: !isReady ? 34 : getDynamicHeight(),
          opacity: isReady ? 1 : 0,
          scaleX: 1,
          scaleY: 1,
          borderTopLeftRadius: isImpacted ? 0 : 18,
          borderTopRightRadius: isImpacted ? 0 : 18,
          borderBottomLeftRadius: (isCalendarMode || isPanelMode || nookMode === 'command-center') ? 28 : 18,
          borderBottomRightRadius: (isCalendarMode || isPanelMode || nookMode === 'command-center') ? 28 : 18,
          filter: "blur(0px)",
          pointerEvents: 'auto'
        }}
        onClick={(e) => {
          e.stopPropagation();
        }}
        onHoverStart={() => {
          pendingCollapseRef.current?.();
          setIsHovered(true);
          if (!compactLyricsOpen && !isPanelMode && nookMode !== 'calendar' && nookMode !== 'command-center') {
            setNookMode(mediaInfo.has_media && isPlaying ? 'music' : 'status');
          }
        }}
        onHoverEnd={() => {
          if (compactLyricsOpen || isPanelMode || notchPinnedRef.current) return;
          // Scrolling to a smaller panel can shrink the notch out from under a
          // pointer that never moved. Wait until the pointer actually moves (or
          // a short timeout passes) before deciding the user really left.
          if (performance.now() - lastWheelSwitchRef.current < 900) {
            deferCollapseUntilPointerMoves();
            return;
          }
          collapseRef.current();
        }}
        style={{ originY: 0 }}
        transition={{
          width: { type: "spring", stiffness: 400, damping: 31 },
          height: { type: "spring", stiffness: 450, damping: 29 },
          y: { type: "spring", stiffness: 550, damping: 45, mass: 0.8, restDelta: 0.001 },
          opacity: { duration: 0.2 },
          borderTopLeftRadius: { type: "spring", stiffness: 1000, damping: 40 },
          borderTopRightRadius: { type: "spring", stiffness: 1000, damping: 40 },
          borderBottomLeftRadius: { type: "spring", stiffness: 1000, damping: 40 },
          borderBottomRightRadius: { type: "spring", stiffness: 1000, damping: 40 },
          default: { type: "spring", stiffness: 500, damping: 30, mass: 1 }
        }}
      >

        <AnimatePresence>
          {isMusicMode && settingsAmbienceEnabled && albumArtUrl && (isHovered || compactLyricsOpen) && !isCalendarMode && (
            <motion.div
              className="notch-ambient-glow"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <AnimatePresence mode="wait">
                <motion.img
                  key={albumArtUrl}
                  src={albumArtUrl}
                  alt=""
                  draggable={false}
                  initial={{ opacity: 0, scale: 1.1 }}
                  animate={{ opacity: 1, scale: 1.8 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                />
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence mode="wait">
          {isExpanded && (
            <motion.div
              key="nook-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1 }}
              style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', borderRadius: 'inherit' }}
            >
              {/* Faster Waiting Transition Area */}
              <AnimatePresence mode="wait">
                {(isHovered || compactLyricsOpen) && isMusicMode && !isCalendarMode ? (
                  <motion.div
                    key="expanded-music"
                    className="expanded-music-container"
                    initial={{ opacity: 0, scale: 0.98 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
                    transition={{ type: "spring", stiffness: 500, damping: 30 }}
                  >
                    {mediaLayout === 'compact' || compactLyricsOpen ? (
                      <CompactMediaPlayer
                        mediaInfo={activeMediaInfo}
                        albumArtUrl={albumArtUrl}
                        albumArtKey={albumArtKey}
                        isPlaying={isPlaying}
                        volume={displayVolume}
                        volumeExpanded={compactVolumeExpanded}
                        onVolumeExpandedChange={setCompactVolumeExpanded}
                        lyricsExpanded={compactLyricsOpen}
                        onLyricsExpandedChange={handleCompactLyricsChange}
                        onTogglePlayPause={togglePlayPause}
                        onVolumeChange={handleVolumeChange}
                        prevFront={prevFront}
                        prevBack={prevBack}
                        nextFront={nextFront}
                        nextBack={nextBack}
                        onAnimatePrev={animatePrev}
                        onAnimateNext={animateNext}
                        onLayoutChange={(layout) => {
                          setMediaLayout(layout);
                          localStorage.setItem("nook-media-layout", layout);
                          window.dispatchEvent(new CustomEvent("settings-changed", { detail: { key: "media-layout", value: layout } }));
                        }}
                      />
                    ) : (
                    <div className="compact-premium-layout">
                      <div className="album-art-section">
                        <motion.div
                          className="premium-album-art"
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setMediaLayout('compact');
                            localStorage.setItem("nook-media-layout", "compact");
                            window.dispatchEvent(new CustomEvent("settings-changed", { detail: { key: "media-layout", value: "compact" } }));
                          }}
                          style={{ cursor: 'pointer' }}
                        >
                          <AnimatePresence mode="wait" initial={false}>
                            {albumArtUrl ? (
                              <motion.img
                                key={`art-${albumArtKey}`}
                                src={albumArtUrl}
                                alt="Art"
                                initial={{ rotateY: 90, opacity: 0 }}
                                animate={{ rotateY: 0, opacity: 1 }}
                                exit={{ rotateY: -90, opacity: 0 }}
                                transition={{ duration: 0.3, ease: "easeInOut" }}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            ) : (
                              <motion.div
                                key="placeholder"
                                className="art-placeholder-mini"
                                initial={{ rotateY: 90, opacity: 0 }}
                                animate={{ rotateY: 0, opacity: 1 }}
                                exit={{ rotateY: -90, opacity: 0 }}
                                transition={{ duration: 0.3, ease: "easeInOut" }}
                              >
                                <MusicNoteIcon size={32} className="music-placeholder-svg" />
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      </div>

                      <div className="metadata-controls-section-middle">
                        <div className="track-header-row">
                          <div className="track-info-middle">
                            <TitleMarquee title={mediaInfo.title} />
                            <span className="premium-artist">{mediaInfo.artist}</span>
                          </div>
                          <div className="header-visualizer-wrap">
                            <div className="header-visualizer">
                              <Visualizer isPlaying={isPlaying} bars={5} height={18} />
                            </div>
                            <motion.button
                              className={`lyrics-toggle-btn ${compactLyricsOpen ? 'active' : ''}`}
                              onClick={(e) => { e.stopPropagation(); handleCompactLyricsChange(!compactLyricsOpen); }}
                              whileTap={{ scale: 0.9 }}
                              data-tooltip="Synced Lyrics"
                            >
                              <Mic2 size={16} />
                            </motion.button>
                            <motion.button
                              className="classic-audio-output-btn"
                              onClick={(e) => { e.stopPropagation(); invoke('open_sound_settings').catch(() => {}); }}
                              whileTap={{ scale: 0.9 }}
                              data-tooltip="Audio Output"
                            >
                              <AudioOutputIcon size={20} style={{ opacity: 0.5 }} />
                            </motion.button>
                          </div>
                        </div>

                        <div className="controls-row-sleek">
                          <motion.button
                            className="sleek-btn previous-btn"
                            onClick={(e) => { e.stopPropagation(); animatePrev(); }}
                            whileHover={{ scale: 1.2 }}
                            whileTap={{ scale: 0.9 }}
                            transition={{ type: "spring", stiffness: 400, damping: 25 }}
                          >
                            <div style={{ position: 'relative', width: 32, height: 16, overflow: 'hidden' }}>
                              <motion.div animate={prevBack} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipBackIcon size={32} />
                              </motion.div>
                              <motion.div animate={prevFront} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipBackIcon size={32} />
                              </motion.div>
                            </div>
                          </motion.button>

                          <motion.button
                            className="sleek-btn play-pause-btn-floating"
                            onClick={(e) => { e.stopPropagation(); togglePlayPause(); }}
                            whileHover={{ scale: 1.2 }}
                            whileTap={{ scale: 0.95 }}
                            transition={{ type: "spring", stiffness: 400, damping: 25 }}
                          >
                            <AnimatePresence mode="wait" initial={false}>
                              <motion.div
                                key={isPlaying ? "pause" : "play"}
                                initial={{ opacity: 0, scale: 0.8 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.8 }}
                                transition={{ duration: 0.15 }}
                                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                              >
                                {isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
                              </motion.div>
                            </AnimatePresence>
                          </motion.button>

                          <motion.button
                            className="sleek-btn next-btn"
                            onClick={(e) => { e.stopPropagation(); animateNext(); }}
                            whileHover={{ scale: 1.2 }}
                            whileTap={{ scale: 0.9 }}
                            transition={{ type: "spring", stiffness: 400, damping: 25 }}
                          >
                            <div style={{ position: 'relative', width: 32, height: 16, overflow: 'hidden' }}>
                              <motion.div animate={nextBack} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipForwardIcon size={32} />
                              </motion.div>
                              <motion.div animate={nextFront} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <SkipForwardIcon size={32} />
                              </motion.div>
                            </div>
                          </motion.button>
                        </div>

                        <div className="volume-slider-container">
                          <VolumeLowIcon size={12} style={{ opacity: 0.5 }} />
                          <div className="slider-track-premium">
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.01"
                              value={displayVolume}
                              onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                              className="premium-slider"
                            />
                            <div className="slider-progress-fill" style={{ width: `${displayVolume * 100}%` }} />
                          </div>
                          <VolumeHighIcon size={14} style={{ opacity: 0.5 }} />
                        </div>

                        <AnimatePresence>
                          {classicLyricsOpen && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 140, opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ type: "spring", stiffness: 450, damping: 30 }}
                              style={{ width: '100%', overflow: 'hidden', marginTop: '8px' }}
                            >
                              <SyncedLyrics
                                title={mediaInfo.title}
                                artist={mediaInfo.artist}
                                durationMs={mediaInfo.duration_ms}
                                positionMs={mediaInfo.position_ms}
                                isPlaying={isPlaying}
                                onSeek={(pos) => {
                                  invoke('media_seek', { positionMs: pos }).catch(() => {});
                                }}
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                    </div>
                    )}
                  </motion.div>
                ) : (
                  <motion.div
                    key="standard-view-group"
                    initial={{ opacity: 0, y: -5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 5, transition: { duration: 0.1 } }}
                    transition={{ duration: 0.2 }}
                    style={{ width: '100%' }}
                  >
                    <div className="main-row">
                      <AnimatePresence mode="wait">
                        {(showPowerPulse || showLowBatteryPulse || showUpdatePulse) && !isHovered ? (
                          showUpdatePulse ? (
                            <motion.div
                              key="update-pulse-view"
                              initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
                              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                              exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
                              className="power-pulse-content"
                            >
                              <GreenDownArrowIcon />
                              <span className="label" style={{ color: "#32D74B" }}>
                                Update Available
                              </span>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="pulse-view"
                              initial={{ opacity: 0, scale: 0.95, filter: "blur(4px)" }}
                              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                              exit={{ opacity: 0, scale: 1.05, filter: "blur(4px)" }}
                              className="power-pulse-content"
                            >
                              {updateAvailable && <GreenDownArrowIcon />}
                              <BatteryIcon charging={isCharging} level={batteryLevel} threshold={lowBatteryThreshold} />
                              <span className="label" style={{ color: showLowBatteryPulse ? "#FF453A" : "inherit" }}>
                                {showLowBatteryPulse ? "Low Battery" : (isCharging ? "Charging" : "On Battery")} • {batteryLevel}%
                              </span>
                            </motion.div>
                          )
                        ) : (
                          <motion.div
                            key="standard-view"
                            className="main-row-inner"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                          >
                            {/* Left: update activity (takes priority), visualizer (music), or weather (command-center, calendar) */}
                            <div className="side-content left">
                              {updateAvailable && showUpdateIndicator ? (
                                <AnimatePresence>
                                  <motion.div
                                    key="update-activity"
                                    initial={{ scale: 0.8, opacity: 0 }}
                                    animate={{ scale: 1, opacity: 1 }}
                                    exit={{ scale: 0.8, opacity: 0 }}
                                  >
                                    <UpdateActivity />
                                  </motion.div>
                                </AnimatePresence>
                              ) : focus.session && !isMusicMode && !isHovered ? (
                                <motion.div
                                  key="focus-pill"
                                  className="nk-focus-pill"
                                  initial={{ scale: 0.8, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  onClick={(e) => { e.stopPropagation(); setNookMode('focus'); setIsHovered(true); }}
                                  title={focus.paused ? 'Focus paused' : 'Focus session'}
                                >
                                  <FocusRing progress={focus.progress} size={16} stroke={2.5} />
                                  <span style={{ opacity: focus.paused ? 0.55 : 1 }}>{formatClock(focus.remainingMs)}</span>
                                </motion.div>
                              ) : isMusicMode && settingsVisualizerEnabled ? (
                                <AnimatePresence>
                                  {settingsVisualizerEnabled && (
                                    <motion.div
                                      key="visualizer"
                                      initial={{ scale: 0.8, opacity: 0 }}
                                      animate={{ scale: 1, opacity: 1 }}
                                      exit={{ scale: 0.8, opacity: 0 }}
                                    >
                                      <Visualizer isPlaying={isPlaying} />
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              ) : (!isMusicMode && isHovered && statusWidgets.left.length > 0) ? (
                                <motion.div
                                  key="left-widgets"
                                  className="passive-features-group"
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.2 }}
                                >
                                  {statusWidgets.left.map(renderStatusWidget)}
                                </motion.div>
                              ) : null}
                            </div>

                            {/* Center - Time (always visible) & Optional Mascot Eyes */}
                            <div className="time-center" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {settingsMascotEyesEnabled && (
                                <NotchEyes size="compact" />
                              )}
                              <div className="time-flip-container" onClick={toggleCalendarMode}>
                                <AnimatePresence initial={false}>
                                  {isCompactTimerVisible || isTimerFinished ? (
                                    <motion.span
                                      key="timer"
                                      className={`time compact-timer ${isTimerFinished ? 'timer-finished' : ''}`}
                                      initial={{ rotateX: -90, opacity: 0 }}
                                      animate={{ rotateX: 0, opacity: 1 }}
                                      exit={{ rotateX: 90, opacity: 0 }}
                                      transition={{ type: "spring", stiffness: 600, damping: 30 }}
                                    >
                                      {isTimerRunning || isTimerFinished
                                        ? formatTimerTime(timerSeconds)
                                        : <StopwatchReadout base={stopwatch.base} startedAt={stopwatch.startedAt} precise={false} />}
                                    </motion.span>
                                  ) : (
                                    <motion.span
                                      key="clock"
                                      className="time"
                                      initial={{ rotateX: -90, opacity: 0 }}
                                      animate={{ rotateX: 0, opacity: 1 }}
                                      exit={{ rotateX: 90, opacity: 0 }}
                                      transition={{ type: "spring", stiffness: 600, damping: 30 }}
                                    >
                                      {time}
                                    </motion.span>
                                  )}
                                </AnimatePresence>
                              </div>
                            </div>

                            {/* Right: album art (music) or battery (command-center, calendar) */}
                            <div className="side-content right">
                              {isMusicMode && settingsAlbumArtEnabled ? (
                                <AnimatePresence mode="wait">
                                  <motion.div
                                    key="album-art"
                                    className="album-art-glow-wrapper"
                                    initial={{ opacity: 0, scale: 0.8 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    exit={{ opacity: 0, y: -20, scale: 0.8, filter: "blur(8px)" }}
                                    transition={{ duration: 0.12 }}
                                  >
                                    {albumArtUrl && settingsCompactGlowEnabled && (
                                      <img
                                        src={albumArtUrl}
                                        alt=""
                                        className="album-art-glow-bg"
                                        draggable={false}
                                      />
                                    )}
                                    <button
                                      className={`album-art${isHovered ? ' album-art-large' : ''}${!isPlaying ? ' paused' : ''}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        togglePlayPause();
                                      }}
                                      onDoubleClick={(e) => {
                                        e.stopPropagation();
                                        skipNext();
                                      }}
                                      onContextMenu={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        skipPrevious();
                                      }}
                                    >
                                      <div className="album-art-inner">
                                        <AnimatePresence mode="wait" initial={false}>
                                          {albumArtUrl ? (
                                            <motion.img
                                              key={`compact-art-${albumArtKey}`}
                                              src={albumArtUrl}
                                              alt="Art"
                                              draggable={false}
                                              initial={{ rotateY: 90, opacity: 0 }}
                                              animate={{ rotateY: 0, opacity: 1 }}
                                              exit={{ rotateY: -90, opacity: 0 }}
                                              transition={{ duration: 0.25, ease: "easeInOut" }}
                                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                            />
                                          ) : (
                                            <motion.div
                                              key="compact-placeholder"
                                              className="album-art-placeholder"
                                              initial={{ rotateY: 90, opacity: 0 }}
                                              animate={{ rotateY: 0, opacity: 1 }}
                                              exit={{ rotateY: -90, opacity: 0 }}
                                              transition={{ duration: 0.25, ease: "easeInOut" }}
                                            >
                                              <MusicNoteIcon className="music-placeholder-svg-small" />
                                          </motion.div>
                                        )}
                                      </AnimatePresence>
                                      <div className="album-art-overlay">
                                        <div className="control-icon-small">
                                          {isPlaying ? <PauseIcon /> : <PlayIcon />}
                                        </div>
                                      </div>
                                    </div>
                                  </button>
                                  </motion.div>
                                </AnimatePresence>
                              ) : (!isMusicMode && isHovered && statusWidgets.right.length > 0) ? (
                                <motion.div
                                  key="right-widgets"
                                  className="passive-features-group"
                                  initial={{ opacity: 0 }}
                                  animate={{ opacity: 1 }}
                                  exit={{ opacity: 0 }}
                                  transition={{ duration: 0.2 }}
                                >
                                  {statusWidgets.right.map(renderStatusWidget)}
                                </motion.div>
                              ) : null}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Command Center Panel */}
              <AnimatePresence>
                {nookMode === 'command-center' && (
                  <motion.div
                    className="command-center-content-minimal"
                    onClick={e => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    {/* Pills Grid */}
                    <div className="cc-pills-grid">
                      {/* Wi-Fi Pill */}
                      <div
                        className={`cc-pill-tile ${wifiEnabled ? 'active' : ''}`}
                        onClick={(e) => { e.stopPropagation(); toggleWifi(); }}
                        onContextMenu={handleWifiRightClick}
                      >
                        <div className="cc-pill-icon-wrapper">
                          <WifiIcon enabled={wifiEnabled} connected={wifiConnected} />
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">Wi-Fi</span>
                          <span className="cc-pill-status">{wifiStatus === null ? '…' : !wifiEnabled ? 'Off' : wifiConnected ? (wifiStatus.ssid || 'Connected') : 'Not connected'}</span>
                        </div>
                        <button
                          className="cc-pill-more"
                          aria-label="Wi-Fi networks"
                          title="Wi-Fi networks"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNookMode("wifi");
                          }}
                        >
                          <ChevronRight size={14} />
                        </button>
                      </div>

                      {/* Dock Mode Pill */}
                      <div
                        className={`cc-pill-tile ${dockEnabled && dockMode === 'fixed' ? 'active' : ''}`}
                        onClick={toggleDockModeSetting}
                        title={dockEnabled ? `Dock Mode: ${dockMode}` : "Dock disabled: Normal taskbar active (Click to enable)"}
                      >
                        <div className="cc-pill-icon-wrapper">
                          <DockIcon />
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">Dock Mode</span>
                          <span className="cc-pill-status">{!dockEnabled ? 'Taskbar' : dockMode === 'fixed' ? 'Fixed' : dockMode === 'smart' ? 'Smart' : 'Peek'}</span>
                        </div>
                      </div>

                      {/* Bluetooth Pill */}
                      <div
                        className={`cc-pill-tile ${bluetoothEnabled ? 'active' : ''}`}
                        onClick={(e) => { e.stopPropagation(); toggleBluetooth(); }}
                        onContextMenu={handleBluetoothRightClick}
                      >
                        <div className="cc-pill-icon-wrapper">
                          <BluetoothIcon />
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">Bluetooth</span>
                          <span className="cc-pill-status">{!bluetoothEnabled ? 'Off' : (connectedBtDevice || 'On')}</span>
                        </div>
                        <button
                          className="cc-pill-more"
                          aria-label="Bluetooth devices"
                          title="Bluetooth devices"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNookMode("bluetooth");
                          }}
                        >
                          <ChevronRight size={14} />
                        </button>
                      </div>

                      {/* Notch Mode Pill */}
                      <div
                        className={`cc-pill-tile ${notchMode === 'fixed' ? 'active' : ''}`}
                        onClick={toggleNotchModeSetting}
                      >
                        <div className="cc-pill-icon-wrapper">
                          <NotchIcon />
                        </div>
                        <div className="cc-pill-info">
                          <span className="cc-pill-title">Notch Mode</span>
                          <span className="cc-pill-status">{notchMode === 'fixed' ? 'Fixed' : notchMode === 'smart' ? 'Smart' : 'Peek'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Circular Actions Row */}
                    <div className="cc-circular-actions-row">
                      <button
                        className={`cc-circular-btn ${dndActive ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = !dndActive;
                          setDndActive(next);
                          invoke("set_do_not_disturb", { enabled: next }).catch(() => setDndActive(!next));
                        }}
                        title="Do Not Disturb (hides notification banners)"
                      >
                        <MoonIcon />
                      </button>
                      <button
                        className="cc-circular-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          setNookMode('spotlight');
                          setIsHovered(true);
                        }}
                        title="AI Spotlight Bar (Alt + Space)"
                      >
                        <Sparkles size={14} color="#a78bfa" />
                      </button>
                      <button
                        className={`cc-circular-btn ${!dockEnabled ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextVal = !dockEnabled;
                          setDockEnabled(nextVal);
                          localStorage.setItem("nook-dock-enabled", String(nextVal));
                          invoke("save_setting", { key: "nook-dock-enabled", value: String(nextVal) }).catch(() => {});
                          invoke("toggle_dock", { enable: nextVal }).catch(() => {});
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          invoke("open_tray_window");
                        }}
                        title={dockEnabled ? "Switch to Normal Windows Taskbar (Right-click: System Tray)" : "Restore Nook Dock (Right-click: System Tray)"}
                      >
                        <TrayIcon />
                      </button>
                      <button
                        className="cc-circular-btn"
                        onClick={(e) => { e.stopPropagation(); openSettingsWindow(); }}
                        title="Settings"
                      >
                        <SettingsIcon />
                      </button>
                      <button
                        className="cc-circular-btn"
                        onClick={(e) => { e.stopPropagation(); setNookMode('todo'); }}
                        title="To-Do List"
                      >
                        <CheckSquare size={14} />
                      </button>
                      <button
                        className="cc-circular-btn"
                        onClick={(e) => { e.stopPropagation(); setNookMode('shelf'); }}
                        title="Drop Zone & File Shelf"
                      >
                        <FolderDown size={14} color="#34d399" />
                      </button>
                      {enabledPanels.has('focus') && (
                        <button
                          className={`cc-circular-btn ${focus.session ? 'active' : ''}`}
                          onClick={(e) => { e.stopPropagation(); setNookMode('focus'); }}
                          title="Focus"
                        >
                          <Target size={14} color="var(--nook-ember, #ff8a3d)" />
                        </button>
                      )}
                      {enabledPanels.has('clipboard') && (
                        <button
                          className="cc-circular-btn"
                          onClick={(e) => { e.stopPropagation(); setNookMode('clipboard'); }}
                          title="Clipboard history"
                        >
                          <ClipboardList size={14} />
                        </button>
                      )}
                      {enabledPanels.has('notes') && (
                        <button
                          className="cc-circular-btn"
                          onClick={(e) => { e.stopPropagation(); setNookMode('notes'); }}
                          title="Quick notes"
                        >
                          <NotebookPen size={14} />
                        </button>
                      )}
                      {enabledPanels.has('system') && (
                        <button
                          className="cc-circular-btn"
                          onClick={(e) => { e.stopPropagation(); setNookMode('system'); }}
                          title="System monitor"
                        >
                          <Activity size={14} />
                        </button>
                      )}
                      <button
                        className={`cc-circular-btn ${settingsMascotEyesEnabled ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextVal = !settingsMascotEyesEnabled;
                          setSettingsMascotEyesEnabled(nextVal);
                          localStorage.setItem("nook-mascot-eyes-enabled", String(nextVal));
                          invoke("save_setting", { key: "nook-mascot-eyes-enabled", value: String(nextVal) }).catch(() => {});
                        }}
                        title="Toggle Mascot Eyes"
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        className="cc-circular-btn"
                        onClick={(e) => { e.stopPropagation(); invoke("restart_nook"); }}
                        title="Restart Nook"
                      >
                        <ReloadIcon />
                      </button>
                    </div>

                    {/* Classic Sliders Area */}
                    <div className="cc-classic-sliders-area">
                      {/* Volume Slider */}
                      <div className="cc-classic-slider-row">
                        <div className="cc-classic-slider-label">
                          <VolumeLowIcon style={{ opacity: 0.5 }} />
                          <span>Volume</span>
                        </div>
                        <div className="cc-classic-slider-track">
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            value={displayVolume}
                            onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="cc-classic-input"
                          />
                          <div className="cc-classic-fill" style={{ width: `${displayVolume * 100}%` }} />
                        </div>
                        <span className="cc-classic-percentage">{Math.round(displayVolume * 100)}%</span>
                      </div>

                      {/* Brightness Slider */}
                      <div className="cc-classic-slider-row">
                        <div className="cc-classic-slider-label">
                          <BrightnessLowIcon />
                          <span>Brightness</span>
                        </div>
                        <div className="cc-classic-slider-track">
                          <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={currentBrightness}
                            onChange={(e) => handleBrightnessChange(parseInt(e.target.value))}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            className="cc-classic-input"
                          />
                          <div className="cc-classic-fill" style={{ width: `${currentBrightness}%` }} />
                        </div>
                        <span className="cc-classic-percentage">{currentBrightness}%</span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Calendar & Timer Split View */}
              <AnimatePresence>
                {productivityEnabled && isCalendarMode && (
                  <motion.div
                    className="calendar-timer-content split-view"
                    onClick={e => e.stopPropagation()} /* Block mode switches when clicking inside */
                    {...PANEL_MOTION}
                  >
                    {settingsCalendarEnabled && (
                      <div className="calendar-column">
                        <NotchCalendar caldav={caldav} hour12={!timeFormat24h} />
                      </div>
                    )}

                    {showClockColumn && (
                      <NotchClock
                        timerEnabled={settingsTimerEnabled}
                        stopwatchEnabled={settingsStopwatchEnabled}
                        solo={!settingsCalendarEnabled}
                        timerSeconds={timerSeconds}
                        isTimerRunning={isTimerRunning}
                        formatTimerTime={formatTimerTime}
                        onStartTimer={startTimerSeconds}
                        onToggleTimer={toggleTimer}
                        onResetTimer={resetTimer}
                        stopwatch={stopwatch}
                      />
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* To-Do List Mode (matching img 2) */}
              <AnimatePresence>
                {nookMode === 'todo' && (
                  <motion.div
                    className="todo-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <TodoList onBack={() => setNookMode('status')} timeString={time} />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Drop Zone & File Shelf Mode */}
              <AnimatePresence>
                {nookMode === 'shelf' && (
                  <motion.div
                    className="shelf-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <FileShelf
                      onBack={() => setNookMode('status')}
                      isDraggingExternal={isDraggingOverNotch}
                      onDropComplete={() => setIsDraggingOverNotch(false)}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* AI Spotlight Bar Mode */}
              <AnimatePresence>
                {nookMode === 'spotlight' && (
                  <motion.div
                    className="spotlight-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <SpotlightBar grabFocus={spotlightGrabFocus} onBack={() => setNookMode('status')} />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Nook panels: clipboard history, quick notes, focus, system monitor */}
              <AnimatePresence>
                {nookMode === 'clipboard' && (
                  <motion.div
                    className="nk-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <ClipboardPanel autoFocus={spotlightGrabFocus} onBack={() => setNookMode('status')} />
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {nookMode === 'notes' && (
                  <motion.div
                    className="nk-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <NotesPanel onBack={() => setNookMode('status')} />
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {nookMode === 'focus' && (
                  <motion.div
                    className="nk-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <FocusPanel focus={focus} onBack={() => setNookMode('status')} />
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {nookMode === 'system' && (
                  <motion.div
                    className="nk-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <SystemMonitor onBack={() => setNookMode('status')} />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Wi-Fi Networks Panel */}
              <AnimatePresence>
                {nookMode === 'wifi' && (
                  <motion.div
                    className="wifi-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <WifiPanel
                      enabled={wifiEnabled}
                      onToggle={toggleWifi}
                      onBack={() => setNookMode('command-center')}
                      onPinChange={setNotchPinned}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Bluetooth Devices Panel */}
              <AnimatePresence>
                {nookMode === 'bluetooth' && (
                  <motion.div
                    className="bluetooth-drawer-expanded"
                    onClick={(e) => e.stopPropagation()}
                    {...PANEL_MOTION}
                  >
                    <BluetoothPanel
                      enabled={bluetoothEnabled}
                      onToggle={toggleBluetooth}
                      onBack={() => setNookMode('command-center')}
                      onPinChange={setNotchPinned}
                    />
                  </motion.div>
                )}
              </AnimatePresence>

            </motion.div>
          )}
        </AnimatePresence>

      </motion.div>
    </div>

    </div>
  );
}

function BluetoothIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.9 }}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function BrightnessLowIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}>
      <circle cx="12" cy="12" r="5" fill="currentColor" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function DockIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="14" width="20" height="8" rx="2" />
      <line x1="6" y1="18" x2="6.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="10" y1="18" x2="10.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="14" y1="18" x2="14.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
      <line x1="18" y1="18" x2="18.01" y2="18" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

function NotchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 3h16a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M9 9v4a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V9" />
    </svg>
  );
}

function ReloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
    </svg>
  );
}

export default App;
