import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useSettingsSync } from "./useSettingsSync";

// Each monitor has its own notch window; only the primary one completes
// sessions, so minutes aren't logged once per screen. The others follow
// along through the synced session setting.
const IS_PRIMARY = (() => {
	try {
		return getCurrentWindow().label === "main";
	} catch {
		return true;
	}
})();

/** A running or paused focus session. Times are epoch ms. */
export interface FocusSession {
	durationMs: number;
	/** When the session will end if not paused. */
	endsAt: number;
	/** Remaining time while paused; null while running. */
	pausedRemaining: number | null;
	startedAt: number;
}

const SESSION_KEY = "nook-focus-session";
const LOG_KEY = "nook-focus-log";
const DND_KEY = "nook-focus-dnd";

export function dayKey(d = new Date()) {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function readJson<T>(key: string, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

function persist(key: string, value: unknown) {
	const json = value === null ? null : JSON.stringify(value);
	try {
		if (json === null) localStorage.removeItem(key);
		else localStorage.setItem(key, json);
	} catch {}
	invoke("save_setting", { key, value: json }).catch(() => {});
}

function chime() {
	try {
		const ctx = new AudioContext();
		[0, 0.18, 0.36].forEach((t, i) => {
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.frequency.value = [660, 880, 990][i];
			gain.gain.setValueAtTime(0.0001, ctx.currentTime + t);
			gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + t + 0.02);
			gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.5);
			osc.connect(gain).connect(ctx.destination);
			osc.start(ctx.currentTime + t);
			osc.stop(ctx.currentTime + t + 0.55);
		});
		setTimeout(() => ctx.close(), 1500);
	} catch {}
}

export function useFocusSession() {
	const [session, setSession] = useState<FocusSession | null>(() => readJson<FocusSession | null>(SESSION_KEY, null));
	const [log, setLog] = useState<Record<string, number>>(() => readJson(LOG_KEY, {}));
	const [quietNotifications, setQuietNotifications] = useState(() => localStorage.getItem(DND_KEY) !== "false");
	const [now, setNow] = useState(Date.now());
	const [justFinished, setJustFinished] = useState(false);
	const sessionRef = useRef(session);
	sessionRef.current = session;

	useSettingsSync({
		[LOG_KEY]: (v) => {
			try {
				setLog(typeof v === "string" ? JSON.parse(v) : v);
			} catch {}
		},
		[DND_KEY]: (v) => setQuietNotifications(v !== false && v !== "false"),
		[SESSION_KEY]: (v) => {
			try {
				setSession(v ? (typeof v === "string" ? JSON.parse(v) : v) : null);
			} catch {}
		}
	});

	const addMinutes = useCallback((minutes: number) => {
		if (minutes < 1) return;
		setLog((prev) => {
			const key = dayKey();
			const next = { ...prev, [key]: Math.round((prev[key] ?? 0) + minutes) };
			// Keep ~90 days.
			const keys = Object.keys(next).sort();
			for (const k of keys.slice(0, Math.max(0, keys.length - 90))) delete next[k];
			persist(LOG_KEY, next);
			return next;
		});
	}, []);

	const end = useCallback(
		(completed: boolean) => {
			const s = sessionRef.current;
			if (!s) return;
			const remaining = s.pausedRemaining ?? Math.max(0, s.endsAt - Date.now());
			addMinutes((s.durationMs - remaining) / 60000);
			setSession(null);
			persist(SESSION_KEY, null);
			invoke("set_do_not_disturb", { enabled: false }).catch(() => {});
			if (completed) {
				chime();
				setJustFinished(true);
				setTimeout(() => setJustFinished(false), 8000);
			}
		},
		[addMinutes]
	);

	// Tick once a second only while a session is running.
	useEffect(() => {
		if (!session || session.pausedRemaining !== null) return;
		const tick = () => {
			setNow(Date.now());
			if (IS_PRIMARY && Date.now() >= session.endsAt) end(true);
		};
		tick();
		const id = setInterval(tick, 1000);
		return () => clearInterval(id);
	}, [session, end]);

	const start = useCallback(
		(minutes: number) => {
			const durationMs = Math.round(minutes * 60000);
			if (durationMs <= 0) return;
			const s: FocusSession = { durationMs, endsAt: Date.now() + durationMs, pausedRemaining: null, startedAt: Date.now() };
			setSession(s);
			setJustFinished(false);
			persist(SESSION_KEY, s);
			if (quietNotifications) invoke("set_do_not_disturb", { enabled: true }).catch(() => {});
		},
		[quietNotifications]
	);

	const togglePause = useCallback(() => {
		const s = sessionRef.current;
		if (!s) return;
		const next: FocusSession =
			s.pausedRemaining === null
				? { ...s, pausedRemaining: Math.max(0, s.endsAt - Date.now()) }
				: { ...s, endsAt: Date.now() + s.pausedRemaining, pausedRemaining: null };
		setSession(next);
		persist(SESSION_KEY, next);
	}, []);

	const setQuiet = useCallback((on: boolean) => {
		setQuietNotifications(on);
		persist(DND_KEY, on);
		if (sessionRef.current && sessionRef.current.pausedRemaining === null) {
			invoke("set_do_not_disturb", { enabled: on }).catch(() => {});
		}
	}, []);

	const remainingMs = session ? (session.pausedRemaining ?? Math.max(0, session.endsAt - now)) : 0;
	const progress = session ? 1 - remainingMs / session.durationMs : 0;

	return {
		session,
		running: !!session && session.pausedRemaining === null,
		paused: !!session && session.pausedRemaining !== null,
		remainingMs,
		progress,
		log,
		todayMinutes: log[dayKey()] ?? 0,
		quietNotifications,
		justFinished,
		start,
		stop: () => end(false),
		togglePause,
		setQuiet
	};
}

export type FocusApi = ReturnType<typeof useFocusSession>;

export function formatClock(ms: number) {
	const total = Math.ceil(ms / 1000);
	const h = Math.floor(total / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Consecutive days (ending today or yesterday) with at least one focused minute. */
export function streakDays(log: Record<string, number>) {
	const d = new Date();
	if (!log[dayKey(d)]) d.setDate(d.getDate() - 1);
	let n = 0;
	while (log[dayKey(d)]) {
		n++;
		d.setDate(d.getDate() - 1);
	}
	return n;
}
