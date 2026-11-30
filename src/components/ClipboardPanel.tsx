import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Check, ClipboardList, Image as ImageIcon, Pin, PinOff, Search, Trash2, X } from "lucide-react";
import { PanelHeader, timeAgo, useNotchKeyboard } from "./panelKit";

export interface ClipEntry {
	id: number;
	kind: "text" | "image";
	text?: string;
	preview?: string;
	width: number;
	height: number;
	pinned: boolean;
	at_ms: number;
}

export function useClipboardHistory() {
	const [items, setItems] = useState<ClipEntry[]>([]);
	useEffect(() => {
		let disposed = false;
		const refresh = () =>
			invoke<ClipEntry[]>("clipboard_history")
				.then((list) => !disposed && setItems(list))
				.catch(() => {});
		refresh();
		const un = listen("clipboard-changed", refresh);
		return () => {
			disposed = true;
			un.then((fn) => fn());
		};
	}, []);
	return items;
}

export function ClipboardPanel({ onBack, autoFocus = false }: { onBack: () => void; autoFocus?: boolean }) {
	const items = useClipboardHistory();
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState(0);
	const [copiedId, setCopiedId] = useState<number | null>(null);
	const { grab } = useNotchKeyboard();
	const searchRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (autoFocus) {
			grab();
			searchRef.current?.focus();
		}
	}, [autoFocus, grab]);

	const visible = useMemo(() => {
		const q = query.trim().toLowerCase();
		const matches = q ? items.filter((i) => i.kind === "text" && i.text!.toLowerCase().includes(q)) : items;
		// Pinned first, each group newest first (backend order).
		return [...matches.filter((i) => i.pinned), ...matches.filter((i) => !i.pinned)];
	}, [items, query]);

	useEffect(() => setSelected(0), [query]);
	useEffect(() => {
		listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`)?.scrollIntoView({ block: "nearest" });
	}, [selected]);

	const copy = useCallback((item: ClipEntry) => {
		invoke("clipboard_copy", { id: item.id })
			.then(() => {
				setCopiedId(item.id);
				setTimeout(() => setCopiedId((c) => (c === item.id ? null : c)), 1200);
			})
			.catch(() => {});
	}, []);

	const onKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "ArrowDown") {
			e.preventDefault();
			setSelected((s) => Math.min(s + 1, visible.length - 1));
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			setSelected((s) => Math.max(s - 1, 0));
		} else if (e.key === "Enter" && visible[selected]) {
			e.preventDefault();
			copy(visible[selected]);
		} else if (e.key === "Escape") {
			e.stopPropagation();
			if (query) setQuery("");
			else onBack();
		}
	};

	const hasUnpinned = items.some((i) => !i.pinned);

	return (
		<div className="nk-panel" onKeyDown={onKeyDown}>
			<PanelHeader title="Clipboard" icon={<ClipboardList size={14} />} onBack={onBack}>
				{hasUnpinned && (
					<button
						className="nk-text-btn"
						onClick={() => invoke("clipboard_clear").catch(() => {})}
						title="Clear everything except pinned items"
					>
						Clear
					</button>
				)}
			</PanelHeader>

			<label className="nk-search" onMouseDown={grab}>
				<Search size={13} />
				<input
					ref={searchRef}
					value={query}
					onFocus={grab}
					onChange={(e) => setQuery(e.target.value)}
					placeholder="Search copied text"
					spellCheck={false}
				/>
				{query && (
					<button className="nk-icon-btn sm" onClick={() => setQuery("")} aria-label="Clear search">
						<X size={12} />
					</button>
				)}
			</label>

			<div className="nk-list nk-scroll" ref={listRef}>
				{visible.length === 0 && (
					<div className="nk-empty">
						{query ? "Nothing matches." : "Copy something and it shows up here. Pin items to keep them."}
					</div>
				)}
				{visible.map((item, index) => (
					<div
						key={item.id}
						data-index={index}
						className={`nk-clip${index === selected ? " selected" : ""}`}
						onMouseEnter={() => setSelected(index)}
						onClick={() => copy(item)}
						title="Click to copy"
					>
						{item.kind === "image" ? (
							<div className="nk-clip-image">
								{item.preview ? <img src={item.preview} alt="" draggable={false} /> : <ImageIcon size={16} />}
								<span className="nk-meta">
									{item.width}×{item.height}
								</span>
							</div>
						) : (
							<div className="nk-clip-text">{item.text}</div>
						)}
						<div className="nk-clip-side">
							<span className="nk-meta">{copiedId === item.id ? <Check size={12} className="nk-ok" /> : timeAgo(item.at_ms)}</span>
							<div className="nk-clip-actions">
								<button
									className={`nk-icon-btn sm${item.pinned ? " on" : ""}`}
									title={item.pinned ? "Unpin" : "Pin (kept across restarts)"}
									onClick={(e) => {
										e.stopPropagation();
										invoke("clipboard_set_pinned", { id: item.id, pinned: !item.pinned }).catch(() => {});
									}}
								>
									{item.pinned ? <PinOff size={12} /> : <Pin size={12} />}
								</button>
								<button
									className="nk-icon-btn sm"
									title="Remove"
									onClick={(e) => {
										e.stopPropagation();
										invoke("clipboard_delete", { id: item.id }).catch(() => {});
									}}
								>
									<Trash2 size={12} />
								</button>
							</div>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
