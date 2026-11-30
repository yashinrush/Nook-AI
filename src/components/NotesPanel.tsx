import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Copy, NotebookPen, Plus, Trash2 } from "lucide-react";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { PanelHeader, useNotchKeyboard } from "./panelKit";

interface Note {
	id: string;
	text: string;
	updatedAt: number;
}

const KEY = "nook-quick-notes";
const MAX_NOTES = 6;

function load(): Note[] {
	try {
		const parsed = JSON.parse(localStorage.getItem(KEY) || "[]");
		if (Array.isArray(parsed) && parsed.length) return parsed;
	} catch {}
	return [{ id: "1", text: "", updatedAt: Date.now() }];
}

function titleOf(note: Note, index: number) {
	const first = note.text.split("\n").find((l) => l.trim())?.trim();
	return first ? first.slice(0, 14) : `Note ${index + 1}`;
}

export function NotesPanel({ onBack }: { onBack: () => void }) {
	const [notes, setNotes] = useState<Note[]>(load);
	const [activeId, setActiveId] = useState(() => notes[0].id);
	const [copied, setCopied] = useState(false);
	const { grab } = useNotchKeyboard();
	const saveTimer = useRef<number | undefined>(undefined);
	const lastSaved = useRef(JSON.stringify(notes));

	const active = notes.find((n) => n.id === activeId) ?? notes[0];

	// Debounced save: localStorage right away is cheap, settings.json (which
	// broadcasts to every window) at most every 600 ms while typing.
	useEffect(() => {
		const json = JSON.stringify(notes);
		if (json === lastSaved.current) return;
		try {
			localStorage.setItem(KEY, json);
		} catch {}
		window.clearTimeout(saveTimer.current);
		saveTimer.current = window.setTimeout(() => {
			lastSaved.current = json;
			invoke("save_setting", { key: KEY, value: json }).catch(() => {});
		}, 600);
	}, [notes]);

	// Flush a pending save when the panel closes.
	useEffect(
		() => () => {
			window.clearTimeout(saveTimer.current);
			const json = localStorage.getItem(KEY);
			if (json && json !== lastSaved.current) invoke("save_setting", { key: KEY, value: json }).catch(() => {});
		},
		[]
	);

	// Edits from another notch (second monitor) or a settings import.
	useSettingsSync({
		[KEY]: (value) => {
			const json = typeof value === "string" ? value : JSON.stringify(value);
			if (json === lastSaved.current) return;
			try {
				const next = JSON.parse(json);
				if (Array.isArray(next) && next.length) {
					lastSaved.current = json;
					setNotes(next);
				}
			} catch {}
		}
	});

	const update = (text: string) =>
		setNotes((list) => list.map((n) => (n.id === active.id ? { ...n, text, updatedAt: Date.now() } : n)));

	const add = () => {
		const note = { id: String(Date.now()), text: "", updatedAt: Date.now() };
		setNotes((list) => [...list, note]);
		setActiveId(note.id);
	};

	const remove = () => {
		const rest = notes.filter((n) => n.id !== active.id);
		const next = rest.length ? rest : [{ id: String(Date.now()), text: "", updatedAt: Date.now() }];
		const index = Math.max(0, notes.findIndex((n) => n.id === active.id) - 1);
		setNotes(next);
		setActiveId((next[index] ?? next[0]).id);
	};

	const words = active.text.trim() ? active.text.trim().split(/\s+/).length : 0;

	return (
		<div className="nk-panel">
			<PanelHeader title="Notes" icon={<NotebookPen size={14} />} onBack={onBack}>
				<button
					className="nk-icon-btn"
					title="Copy note"
					disabled={!active.text}
					onClick={() => {
						navigator.clipboard
							.writeText(active.text)
							.then(() => {
								setCopied(true);
								setTimeout(() => setCopied(false), 1200);
							})
							.catch(() => {});
					}}
				>
					<Copy size={13} />
				</button>
				<button className="nk-icon-btn" title={notes.length > 1 ? "Delete note" : "Clear note"} onClick={remove}>
					<Trash2 size={13} />
				</button>
			</PanelHeader>

			<div className="nk-tabs">
				{notes.map((n, i) => (
					<button
						key={n.id}
						className={`nk-tab${n.id === active.id ? " active" : ""}`}
						onClick={() => setActiveId(n.id)}
					>
						{titleOf(n, i)}
					</button>
				))}
				{notes.length < MAX_NOTES && (
					<button className="nk-tab add" onClick={add} title="New note" aria-label="New note">
						<Plus size={12} />
					</button>
				)}
			</div>

			<textarea
				key={active.id}
				className="nk-notes nk-scroll"
				value={active.text}
				placeholder="Jot something down…"
				spellCheck
				onFocus={grab}
				onMouseDown={grab}
				onChange={(e) => update(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === "Escape") {
						e.stopPropagation();
						(e.target as HTMLTextAreaElement).blur();
					}
				}}
			/>
			<div className="nk-footer">
				<span>{copied ? "Copied" : `${words} word${words === 1 ? "" : "s"}`}</span>
				<span>Saved automatically</span>
			</div>
		</div>
	);
}
