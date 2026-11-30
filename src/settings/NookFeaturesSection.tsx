// Settings for Nook's own panels (clipboard, notes, focus, system monitor)
// and its global hotkeys. Self-contained: reads and writes its keys directly.
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Activity, ClipboardList, Keyboard, NotebookPen, ShieldCheck, Sparkles, Target } from "lucide-react";
import { Dropdown } from "./Dropdown";
import { SettingRow } from "./SettingRow";
import { useSettingsSync } from "../hooks/useSettingsSync";

function read(key: string, fallback: string) {
	try {
		return localStorage.getItem(key) ?? fallback;
	} catch {
		return fallback;
	}
}

function useStoredSetting(key: string, fallback: string) {
	const [value, setValue] = useState(() => read(key, fallback));
	useSettingsSync({ [key]: (v) => setValue(String(v)) });
	const save = (next: string) => {
		setValue(next);
		try {
			localStorage.setItem(key, next);
		} catch {}
		invoke("save_setting", { key, value: next }).catch(() => {});
	};
	return [value, save] as const;
}

function Toggle({ settingKey, label, desc, icon }: { settingKey: string; label: string; desc: string; icon: typeof Activity }) {
	const [value, save] = useStoredSetting(settingKey, "true");
	return (
		<SettingRow icon={icon} label={label} desc={desc}>
			<label className="toggle-switch">
				<input type="checkbox" checked={value !== "false"} onChange={(e) => save(String(e.target.checked))} />
				<span className="slider"></span>
			</label>
		</SettingRow>
	);
}

const HOTKEY_OPTIONS = [
	{ value: "alt+space", label: "Alt + Space" },
	{ value: "ctrl+space", label: "Ctrl + Space" },
	{ value: "ctrl+alt+space", label: "Ctrl + Alt + Space" },
	{ value: "alt+shift+v", label: "Alt + Shift + V" },
	{ value: "ctrl+shift+v", label: "Ctrl + Shift + V" },
	{ value: "ctrl+alt+v", label: "Ctrl + Alt + V" },
	{ value: "off", label: "Off" }
];

function Hotkey({ settingKey, fallback, label, desc, icon }: { settingKey: string; fallback: string; label: string; desc: string; icon: typeof Activity }) {
	const [value, save] = useStoredSetting(settingKey, fallback);
	const options = HOTKEY_OPTIONS.some((o) => o.value === value) ? HOTKEY_OPTIONS : [...HOTKEY_OPTIONS, { value, label: value }];
	return (
		<SettingRow icon={icon} label={label} desc={desc}>
			<Dropdown value={value} options={options} onChange={save} />
		</SettingRow>
	);
}

export function NookFeaturesSection() {
	return (
		<>
			<div className="setting-group-label">Nook Panels</div>
			<div className="setting-group">
				<Toggle settingKey="nook-panel-focus-enabled" icon={Target} label="Focus" desc="Focus sessions with a progress ring in the closed notch and daily stats" />
				<Toggle settingKey="nook-panel-clipboard-enabled" icon={ClipboardList} label="Clipboard History" desc="Recent text and images you've copied; pin the ones to keep" />
				<Toggle settingKey="nook-panel-notes-enabled" icon={NotebookPen} label="Quick Notes" desc="A scratchpad that saves as you type" />
				<Toggle settingKey="nook-panel-system-enabled" icon={Activity} label="System Monitor" desc="Live CPU, GPU, memory and network" />
			</div>

			<div className="setting-group-label">Privacy & Shortcuts</div>
			<div className="setting-group">
				<Toggle
					settingKey="nook-clipboard-enabled"
					icon={ShieldCheck}
					label="Record Clipboard"
					desc="Kept in memory only. Copies that password managers mark private are always skipped."
				/>
				<Hotkey settingKey="nook-spotlight-hotkey" fallback="alt+space" icon={Sparkles} label="Spotlight Shortcut" desc="Search apps and files, or ask AI" />
				<Hotkey
					settingKey="nook-clipboard-hotkey"
					fallback="alt+shift+v"
					icon={Keyboard}
					label="Clipboard Shortcut"
					desc="Open clipboard history from anywhere"
				/>
			</div>
		</>
	);
}
