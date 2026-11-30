import { useState, useEffect, useRef, type FormEvent } from "react";

interface TerminalAppProps {
	accentColor: string;
}

export default function TerminalApp({ accentColor }: TerminalAppProps) {
	const [history, setHistory] = useState<string[]>([
		"Starting Nook...",
		"[INFO] Migrating settings from older versions: done",
		"[INFO] Notch ready: Status → Focus → Spotlight → To-Do → Notes → Clipboard",
		"[INFO] Global shortcuts: Alt+Space (Spotlight), Alt+Shift+V (Clipboard)",
		"[INFO] Clipboard history: in memory, private copies skipped",
		"[INFO] Dock mirrors your taskbar pins",
		"[INFO] Theme: Ember",
		"Nook is ready. Welcome!",
		"Type 'help' to see available commands."
	]);
	const [input, setInput] = useState("");
	const terminalEndRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		if (terminalEndRef.current) {
			terminalEndRef.current.scrollIntoView({ behavior: "smooth" });
		}
	}, [history]);

	const handleCommand = (cmd: string) => {
		const trimmed = cmd.trim().toLowerCase();
		let response: string[] = [];

		if (trimmed === "help") {
			response = [
				"Available Commands:",
				"  help         Show this list of commands",
				"  features     List Nook's major desktop features",
				"  systeminfo   Display mock system specs",
				"  about        Background story of Nook's engineering",
				"  clear        Clear the screen"
			];
		} else if (trimmed === "features") {
			response = [
				"🔥 Nook features:",
				"  - [Focus]      Timed sessions, a ring in the closed notch, quiet banners, streaks.",
				"  - [Spotlight]  Apps, files, units and AI answers. Alt + Space.",
				"  - [Clipboard]  Searchable, pinnable history. Alt + Shift + V.",
				"  - [Notes]      A tabbed scratchpad that saves as you type.",
				"  - [System]     Live CPU, GPU, memory and network graphs.",
				"  - [Dock]       Replaces the taskbar with your real pins and live previews.",
				"  - [Music]      Album art, synced lyrics and a visualizer."
			];
		} else if (trimmed === "systeminfo") {
			response = [
				"💻 System Specifications:",
				"  OS:           Windows 11 Simulator",
				"  Shell:        Tauri v2 App Overlays",
				"  Backend:      Rust compiler v1.75+",
				"  Frontend:     React + TypeScript + TailwindCSS",
				"  Theme:        Ember"
			];
		} else if (trimmed === "about") {
			response = [
				"🛠️ Engineering Backstory:",
				"  Nook started as a fork of Bloom and grew into its own app: a calmer, warmer",
				"  notch built around focus. It's written in Rust with Tauri 2 and React, so it",
				"  runs as a native Windows app and pauses its work when nothing needs it."
			];
		} else if (trimmed === "clear") {
			setHistory([]);
			return;
		} else if (trimmed !== "") {
			response = [`nook: command not found: '${cmd}'. Type 'help' for available actions.`];
		}

		setHistory((prev) => [...prev, `nook@system:~$ ${cmd}`, ...response]);
	};

	const handleSubmit = (e: FormEvent) => {
		e.preventDefault();
		handleCommand(input);
		setInput("");
	};

	return (
		<div className="flex flex-col h-full bg-black/20 text-emerald-400 font-mono text-[12px] p-4 select-text selection:bg-white/10 selection:text-white">
			<div className="flex-1 overflow-y-auto space-y-1.5 scrollbar-thin">
				{history.map((line, idx) => (
					<div
						key={idx}
						className={`${
							line.startsWith("nook@system")
								? "text-white"
								: line.startsWith("[INFO]")
									? "text-white/40"
									: line.startsWith("nook: command not found")
										? "text-rose-400"
										: "text-emerald-400"
						}`}
					>
						{line}
					</div>
				))}
				<div ref={terminalEndRef} />
			</div>

			<form
				onSubmit={handleSubmit}
				className="flex items-center gap-1.5 border-t border-white/5 pt-2 mt-2 select-none"
			>
				<span style={{ color: accentColor }}>nook@system:~$</span>
				<input
					type="text"
					value={input}
					onChange={(e) => setInput(e.target.value)}
					className="flex-1 bg-transparent text-white focus:outline-none caret-emerald-400 select-text"
					autoFocus
				/>
			</form>
		</div>
	);
}
