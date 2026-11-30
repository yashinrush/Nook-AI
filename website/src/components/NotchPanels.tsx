// Website demos of Nook's notch panels: Focus, Spotlight, To-Do, Notes,
// Clipboard and System. They mirror the desktop app's design (same layout,
// Ember accents) but run entirely in the browser with sample data.
import { useEffect, useMemo, useState } from "react";
import {
	Activity,
	AppWindow,
	Check,
	CheckSquare,
	ClipboardList,
	Cpu,
	Flame,
	Gauge,
	MemoryStick,
	Moon,
	NotebookPen,
	Pause,
	Pin,
	Play,
	Search,
	Sparkles,
	Square,
	Target
} from "lucide-react";
import "./NotchPanels.css";

export type DemoPanel = "focus" | "spotlight" | "todo" | "notes" | "clipboard" | "system";
export const DEMO_PANELS: readonly DemoPanel[] = ["focus", "spotlight", "todo", "notes", "clipboard", "system"];
export const DEMO_PANEL_SIZE: Record<DemoPanel, { w: number; h: number }> = {
	focus: { w: 480, h: 256 },
	spotlight: { w: 480, h: 336 },
	todo: { w: 480, h: 290 },
	notes: { w: 480, h: 290 },
	clipboard: { w: 480, h: 300 },
	system: { w: 480, h: 262 }
};

function Header({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
	return (
		<div className="np-header">
			<span className="np-header-icon">{icon}</span>
			<span className="np-title">{title}</span>
			<div className="np-header-actions">{children}</div>
		</div>
	);
}

/* ------------------------------------------------------------------ Focus */
function Ring({ progress, size, stroke, children }: { progress: number; size: number; stroke: number; children?: React.ReactNode }) {
	const r = (size - stroke) / 2;
	const c = 2 * Math.PI * r;
	return (
		<div className="np-ring" style={{ width: size, height: size }}>
			<svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
				<circle cx={size / 2} cy={size / 2} r={r} className="np-ring-track" strokeWidth={stroke} fill="none" />
				<circle
					cx={size / 2}
					cy={size / 2}
					r={r}
					className="np-ring-fill"
					strokeWidth={stroke}
					fill="none"
					strokeLinecap="round"
					strokeDasharray={c}
					strokeDashoffset={c * (1 - progress)}
					transform={`rotate(-90 ${size / 2} ${size / 2})`}
				/>
			</svg>
			<div className="np-ring-center">{children}</div>
		</div>
	);
}

const WEEK = [50, 95, 25, 120, 75, 140, 60];

function FocusDemo() {
	const [minutes, setMinutes] = useState(25);
	// Demo time runs 60× faster so visitors can watch the ring move.
	const [remaining, setRemaining] = useState<number | null>(null);
	const [paused, setPaused] = useState(false);
	const [quiet, setQuiet] = useState(true);

	useEffect(() => {
		if (remaining === null || paused) return;
		const id = setInterval(() => setRemaining((r) => (r === null || r <= 60 ? null : r - 60)), 1000);
		return () => clearInterval(id);
	}, [remaining, paused]);

	const total = minutes * 60;
	const progress = remaining === null ? 0 : 1 - remaining / total;
	const mm = remaining === null ? `${minutes}:00` : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
	const days = ["T", "W", "T", "F", "S", "S", "M"];

	return (
		<div className="np-panel">
			<Header icon={<Target size={14} />} title="Focus">
				<button className={`np-chip ${quiet ? "on" : ""}`} onClick={() => setQuiet((q) => !q)}>
					<Moon size={11} /> Quiet
				</button>
			</Header>
			<div className="np-focus">
				<Ring progress={progress} size={124} stroke={8}>
					<div className="np-focus-time">{mm}</div>
					<div className="np-meta">{remaining === null ? "Ready" : paused ? "Paused" : "Focusing"}</div>
				</Ring>
				<div className="np-focus-side">
					{remaining === null ? (
						<>
							<div className="np-row">
								{[25, 50, 90].map((m) => (
									<button key={m} className={`np-chip ${minutes === m ? "on" : ""}`} onClick={() => setMinutes(m)}>
										{m}m
									</button>
								))}
							</div>
							<button className="np-btn primary" onClick={() => setRemaining(minutes * 60)}>
								<Play size={13} /> Start {minutes}m
							</button>
						</>
					) : (
						<div className="np-row">
							<button className="np-btn primary" onClick={() => setPaused((p) => !p)}>
								{paused ? <Play size={13} /> : <Pause size={13} />} {paused ? "Resume" : "Pause"}
							</button>
							<button className="np-btn" onClick={() => setRemaining(null)}>
								<Square size={12} /> End
							</button>
						</div>
					)}
					<div className="np-stats">
						<div>
							<b>1h 0m</b>
							<span className="np-meta">today</span>
						</div>
						<div>
							<b>
								<Flame size={12} className="np-ember" /> 7
							</b>
							<span className="np-meta">day streak</span>
						</div>
					</div>
					<div className="np-week">
						{WEEK.map((m, i) => (
							<div key={i} className="np-week-col">
								<div className="np-week-bar">
									<div className={`np-week-fill ${i === 6 ? "today" : ""}`} style={{ height: `${(m / 140) * 100}%` }} />
								</div>
								<span>{days[i]}</span>
							</div>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

/* -------------------------------------------------------------- Spotlight */
const APPS = ["Visual Studio Code", "Spotify", "Figma", "Discord", "File Explorer", "Windows Terminal", "Notion"];

function SpotlightDemo() {
	const [q, setQ] = useState("");
	const results = useMemo(() => {
		const query = q.trim().toLowerCase();
		const list: { icon: React.ReactNode; title: string; sub: string; badge: string }[] = [];
		const math = query.match(/^(\d+(?:\.\d+)?)\s*usd\s*(?:to|in)\s*inr$/);
		if (math) list.push({ icon: <Sparkles size={15} />, title: `₹${(parseFloat(math[1]) * 84).toFixed(2)}`, sub: `${math[1]} USD in INR`, badge: "Convert" });
		APPS.filter((a) => !query || a.toLowerCase().includes(query))
			.slice(0, 3)
			.forEach((a) => list.push({ icon: <AppWindow size={15} />, title: a, sub: "Open app", badge: "App" }));
		list.push({ icon: <Sparkles size={15} />, title: query ? `Ask AI: "${q.trim()}"` : "Ask Nook AI anything…", sub: "Answers from Gemini with your own key", badge: "AI" });
		return list.slice(0, 4);
	}, [q]);

	return (
		<div className="np-panel">
			<label className="np-search big">
				<Sparkles size={15} className="np-ember" />
				<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search apps, convert 50 usd to inr, or ask AI" spellCheck={false} />
				<kbd>Alt + Space</kbd>
			</label>
			<div className="np-list">
				{results.map((r, i) => (
					<div key={i} className={`np-result ${i === 0 ? "selected" : ""}`}>
						<span className="np-result-icon">{r.icon}</span>
						<div className="np-result-text">
							<b>{r.title}</b>
							<span className="np-meta">{r.sub}</span>
						</div>
						<span className="np-badge">{r.badge}</span>
					</div>
				))}
			</div>
		</div>
	);
}

/* ------------------------------------------------------------------ To-Do */
function TodoDemo() {
	const [todos, setTodos] = useState([
		{ text: "Review pull requests", done: true },
		{ text: "Write release notes", done: true },
		{ text: "Design the focus streak badge", done: false },
		{ text: "Reply to beta testers", done: false }
	]);
	const done = todos.filter((t) => t.done).length;
	return (
		<div className="np-panel">
			<Header icon={<CheckSquare size={14} />} title="To-Do">
				<span className="np-meta">
					{done}/{todos.length} done
				</span>
			</Header>
			<div className="np-progress">
				<div style={{ width: `${(done / todos.length) * 100}%` }} />
			</div>
			<div className="np-list">
				{todos.map((t, i) => (
					<button
						key={i}
						className={`np-todo ${t.done ? "done" : ""}`}
						onClick={() => setTodos((list) => list.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
					>
						<span className="np-check">{t.done && <Check size={11} />}</span>
						{t.text}
					</button>
				))}
			</div>
		</div>
	);
}

/* ------------------------------------------------------------------ Notes */
function NotesDemo() {
	const [text, setText] = useState(
		"Launch checklist\n- Record the focus mode demo\n- Update the README screenshots\n- Ship to the beta channel\n\nIdea: weekly focus summary on Sundays"
	);
	const words = text.trim() ? text.trim().split(/\s+/).length : 0;
	return (
		<div className="np-panel">
			<Header icon={<NotebookPen size={14} />} title="Notes" />
			<div className="np-tabs">
				<span className="np-tab active">Launch checklist</span>
				<span className="np-tab">Groceries</span>
			</div>
			<textarea className="np-notes" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
			<div className="np-footer">
				<span>{words} words</span>
				<span>Saved automatically</span>
			</div>
		</div>
	);
}

/* -------------------------------------------------------------- Clipboard */
const CLIPS = [
	{ text: 'git commit -m "feat: ember theme"', ago: "1h ago", pinned: true },
	{ text: "https://github.com/yashinrush/Nook-AI/releases/latest", ago: "1m ago" },
	{ text: "Meeting notes: ship focus mode, polish notch transitions", ago: "5m ago" },
	{ text: "#FF8A3D", ago: "12m ago" },
	{ text: "Flight NK 204 · Gate 12 · Boarding 18:40", ago: "1h ago" }
];

function ClipboardDemo() {
	const [q, setQ] = useState("");
	const [copied, setCopied] = useState<number | null>(null);
	const list = CLIPS.map((c, i) => ({ ...c, i })).filter((c) => c.text.toLowerCase().includes(q.toLowerCase()));
	return (
		<div className="np-panel">
			<Header icon={<ClipboardList size={14} />} title="Clipboard">
				<kbd className="np-kbd">Alt + Shift + V</kbd>
			</Header>
			<label className="np-search">
				<Search size={13} />
				<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search copied text" spellCheck={false} />
			</label>
			<div className="np-list">
				{list.map((c) => (
					<button
						key={c.i}
						className="np-clip"
						onClick={() => {
							setCopied(c.i);
							setTimeout(() => setCopied((x) => (x === c.i ? null : x)), 1200);
						}}
					>
						<span className="np-clip-text">{c.text}</span>
						<span className="np-meta">
							{copied === c.i ? (
								<>
									<Check size={12} className="np-ok" /> Copied
								</>
							) : (
								c.ago
							)}
						</span>
						{c.pinned && <Pin size={12} className="np-ember" />}
					</button>
				))}
				{list.length === 0 && <div className="np-empty">Nothing matches.</div>}
			</div>
		</div>
	);
}

/* ----------------------------------------------------------------- System */
const HIST = 40;
function Spark({ values, alt }: { values: number[]; alt?: boolean }) {
	const w = 120;
	const h = 30;
	const top = Math.max(100, ...values);
	const step = w / (HIST - 1);
	const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 1 - (v / top) * (h - 2)).toFixed(1)}`);
	return (
		<svg className={`np-spark ${alt ? "alt" : ""}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
			<polygon className="np-spark-area" points={`0,${h} ${pts.join(" ")} ${w},${h}`} />
			<polyline className="np-spark-line" points={pts.join(" ")} fill="none" vectorEffect="non-scaling-stroke" />
		</svg>
	);
}

function useWalk(start: number, spread: number) {
	const [vals, setVals] = useState(() => Array.from({ length: HIST }, () => start));
	useEffect(() => {
		const id = setInterval(
			() =>
				setVals((v) => {
					const last = v[v.length - 1];
					const next = Math.min(100, Math.max(2, last + (Math.random() - 0.5) * spread));
					return [...v.slice(1), next];
				}),
			700
		);
		return () => clearInterval(id);
	}, [spread]);
	return vals;
}

function SystemDemo() {
	const cpu = useWalk(28, 18);
	const gpu = useWalk(12, 12);
	const mem = useWalk(62, 3);
	const down = useWalk(40, 30);
	const up = useWalk(10, 10);
	const pct = (v: number[]) => `${Math.round(v[v.length - 1])}%`;
	return (
		<div className="np-panel">
			<Header icon={<Activity size={14} />} title="System">
				<span className="np-meta">188 GB free</span>
			</Header>
			<div className="np-tiles">
				<div className="np-tile">
					<div className="np-tile-head">
						<Cpu size={12} /> CPU <b>{pct(cpu)}</b>
					</div>
					<Spark values={cpu} />
				</div>
				<div className="np-tile">
					<div className="np-tile-head">
						<Gauge size={12} /> GPU <b>{pct(gpu)}</b>
					</div>
					<Spark values={gpu} />
				</div>
				<div className="np-tile">
					<div className="np-tile-head">
						<MemoryStick size={12} /> Memory <b>{pct(mem)}</b>
					</div>
					<Spark values={mem} />
				</div>
				<div className="np-tile">
					<div className="np-tile-head">
						<Activity size={12} /> Network <b>{(down[down.length - 1] * 12).toFixed(0)} KB/s</b>
					</div>
					<div className="np-net">
						<Spark values={down} />
						<Spark values={up} alt />
					</div>
				</div>
			</div>
		</div>
	);
}

export function NotchPanel({ panel }: { panel: DemoPanel }) {
	switch (panel) {
		case "focus":
			return <FocusDemo />;
		case "spotlight":
			return <SpotlightDemo />;
		case "todo":
			return <TodoDemo />;
		case "notes":
			return <NotesDemo />;
		case "clipboard":
			return <ClipboardDemo />;
		case "system":
			return <SystemDemo />;
	}
}
