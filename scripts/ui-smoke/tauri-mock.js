// Minimal stand-in for Tauri's IPC so the notch UI runs in a plain browser.
// Commands return realistic sample data; events can be fired with __emit().
(() => {
  const callbacks = new Map();
  let nextId = 1;
  const listeners = new Map(); // event -> [handlerId]
  const log = (window.__ipcLog = []);
  const now = Date.now();
  let clipboard = [
    { id: 1, kind: "text", text: "git commit -m \"feat: ember theme\"", width: 0, height: 0, pinned: true, at_ms: now - 3600e3 },
    { id: 2, kind: "text", text: "https://github.com/yashinrush/Nook-AI/releases/latest", width: 0, height: 0, pinned: false, at_ms: now - 60e3 },
    { id: 3, kind: "text", text: "Meeting notes: ship focus mode, polish notch transitions, test clipboard history on Windows 11", width: 0, height: 0, pinned: false, at_ms: now - 300e3 },
  ];
  [
    "bun run tauri dev",
    "#FF8A3D",
    "Thanks! I'll take a look this afternoon and get back to you.",
    "C:\Users\you\Documents\Design\notch-v2.fig",
    "SELECT name, focus_minutes FROM sessions ORDER BY created_at DESC LIMIT 7;",
    "Flight NK 204 · Gate 12 · Boarding 18:40",
    "npm install framer-motion",
    "192.168.1.24",
    "Remember to water the plants 🌱",
    "https://tauri.app/start/",
    "Q3 roadmap: focus streaks, weekly summary, calendar sync polish",
    "ssh deploy@staging.example.com",
  ].forEach((text, i) => clipboard.push({ id: i + 4, kind: "text", text, width: 0, height: 0, pinned: false, at_ms: now - (i + 4) * 900e3 }));

  const settings = {};
  const results = {
    load_settings: () => settings,
    get_notch_mode_for_window: () => "fixed",
    get_update_state: () => ({ available: false }),
    get_cpu_usage: () => 23,
    get_ram_usage: () => 61,
    get_disk_space: () => 48,
    get_network_speed: () => [120000, 24000],
    get_volume_state: () => ({ volume: 0.6, is_muted: false }),
    get_brightness: () => 70,
    get_battery_saver_state: () => false,
    get_bluetooth_state: () => true,
    get_wifi_status: () => ({ enabled: true, connected: true, ssid: "Home WiFi", signal: 80 }),
    get_do_not_disturb: () => false,
    has_battery: () => true,
    get_battery_details: () => null,
    get_system_accent_color: () => "#0078d4",
    get_installed_apps: () => [{ name: "Notepad", path: "C:\\Windows\\notepad.exe" }],
    search_user_files: () => [],
    clipboard_history: () => clipboard,
    clipboard_set_pinned: ({ id, pinned }) => { clipboard = clipboard.map((c) => (c.id === id ? { ...c, pinned } : c)); fire("clipboard-changed", null); },
    clipboard_delete: ({ id }) => { clipboard = clipboard.filter((c) => c.id !== id); fire("clipboard-changed", null); },
    clipboard_clear: () => { clipboard = clipboard.filter((c) => c.pinned); fire("clipboard-changed", null); },
    system_stats: () => ({
      cpu: 18 + Math.random() * 30, gpu: 5 + Math.random() * 20,
      mem_used: 9.8e9 + Math.random() * 4e8, mem_total: 16e9,
      net_down: 50e3 + Math.random() * 900e3, net_up: 10e3 + Math.random() * 90e3,
      disk_used: 310e9, disk_total: 512e9,
    }),
    caldav_get_cache: () => ({ connected: false, syncedAt: null, account: null, links: [], calendars: [], events: [] }),
    bluetooth_list_devices: () => [],
    usb_list_devices: () => [],
    jack_list_devices: () => [],
    wifi_list_networks: () => ({ networks: [] }),
    shelf_thumbnail: () => ({ thumb: null }),
    get_custom_icons: () => ({}),
    load_pinned_apps: () => [],
    get_active_windows: () => [],
    save_setting: ({ key, value }) => { settings[key] = value; fire("settings-changed", { key, value }); },
  };

  // Scripts can add or override commands (e.g. dock apps for screenshots).
  window.__mockResults = results;

  function fire(event, payload) {
    for (const id of listeners.get(event) || []) {
      const cb = callbacks.get(id);
      if (cb) cb({ event, id, payload });
    }
  }
  window.__emit = fire;

  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback(cb, once) {
      const id = nextId++;
      callbacks.set(id, (...a) => { if (once) callbacks.delete(id); return cb && cb(...a); });
      return id;
    },
    unregisterCallback(id) { callbacks.delete(id); },
    convertFileSrc: (p) => p,
    async invoke(cmd, args = {}) {
      log.push(cmd);
      if (cmd === "plugin:event|listen") {
        const arr = listeners.get(args.event) || [];
        arr.push(args.handler);
        listeners.set(args.event, arr);
        return args.handler;
      }
      if (cmd === "plugin:event|unlisten") return null;
      if (cmd === "plugin:event|emit" || cmd === "plugin:event|emit_to") { fire(args.event, args.payload); return null; }
      if (cmd.startsWith("plugin:window|")) {
        if (/is_visible|is_focused|is_maximized/.test(cmd)) return true;
        if (/scale_factor/.test(cmd)) return 1;
        if (/position|size/.test(cmd)) return { x: 0, y: 0, width: 1000, height: 520, type: "Physical" };
        return null;
      }
      if (cmd.startsWith("plugin:clipboard-manager|read_text")) return "Clipboard sample text";
      if (cmd.startsWith("plugin:")) return null;
      const r = results[cmd];
      return typeof r === "function" ? r(args) : r ?? null;
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
})();
