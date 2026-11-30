// Shared pieces for the notch's full-size panels (clipboard, notes, focus,
// system monitor): a header row and the keyboard-focus hook.
import React, { useCallback, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ChevronLeft } from "lucide-react";
import "./NookPanels.css";

function setNotchKeyboardFocus(focused: boolean) {
	if ((window as any).__TAURI_INTERNALS__) {
		invoke("set_notch_keyboard_focus", { focused }).catch(() => {});
	}
}

/**
 * The notch window normally never takes focus (so clicking it doesn't steal
 * the foreground from your app). Text fields call `grab` on focus to receive
 * keystrokes; focus is always released when the panel unmounts.
 */
export function useNotchKeyboard() {
	useEffect(() => () => setNotchKeyboardFocus(false), []);
	const grab = useCallback(() => setNotchKeyboardFocus(true), []);
	const release = useCallback(() => setNotchKeyboardFocus(false), []);
	return { grab, release };
}

export function PanelHeader({
	title,
	icon,
	onBack,
	children
}: {
	title: string;
	icon?: React.ReactNode;
	onBack?: () => void;
	children?: React.ReactNode;
}) {
	return (
		<div className="nk-header">
			{onBack && (
				<button className="nk-icon-btn" onClick={onBack} title="Back" aria-label="Back">
					<ChevronLeft size={15} />
				</button>
			)}
			{icon && <span className="nk-header-icon">{icon}</span>}
			<span className="nk-title">{title}</span>
			<div className="nk-header-actions">{children}</div>
		</div>
	);
}

export function timeAgo(ms: number, now = Date.now()): string {
	const s = Math.max(0, Math.round((now - ms) / 1000));
	if (s < 45) return "just now";
	const m = Math.round(s / 60);
	if (m < 60) return `${m}m ago`;
	const h = Math.round(m / 60);
	if (h < 24) return `${h}h ago`;
	return `${Math.round(h / 24)}d ago`;
}
