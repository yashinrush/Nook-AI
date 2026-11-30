import { useState } from "react";
import { Flame, Moon, Minus, Pause, Play, Plus, Square, Target } from "lucide-react";
import { dayKey, formatClock, streakDays, type FocusApi } from "../hooks/useFocusSession";
import { PanelHeader } from "./panelKit";

const PRESETS = [25, 50, 90];

export function FocusRing({ progress, size, stroke, children }: { progress: number; size: number; stroke: number; children?: React.ReactNode }) {
	const r = (size - stroke) / 2;
	const c = 2 * Math.PI * r;
	return (
		<div className="nk-ring" style={{ width: size, height: size }}>
			<svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
				<circle cx={size / 2} cy={size / 2} r={r} className="nk-ring-track" strokeWidth={stroke} fill="none" />
				<circle
					cx={size / 2}
					cy={size / 2}
					r={r}
					className="nk-ring-fill"
					strokeWidth={stroke}
					fill="none"
					strokeLinecap="round"
					strokeDasharray={c}
					strokeDashoffset={c * (1 - Math.min(1, Math.max(0, progress)))}
					transform={`rotate(-90 ${size / 2} ${size / 2})`}
				/>
			</svg>
			{children && <div className="nk-ring-center">{children}</div>}
		</div>
	);
}

function WeekBars({ log }: { log: Record<string, number> }) {
	const days = Array.from({ length: 7 }, (_, i) => {
		const d = new Date();
		d.setDate(d.getDate() - (6 - i));
		return { label: d.toLocaleDateString(undefined, { weekday: "narrow" }), minutes: log[dayKey(d)] ?? 0, today: i === 6 };
	});
	const max = Math.max(60, ...days.map((d) => d.minutes));
	return (
		<div className="nk-week" aria-label="Focus minutes, last 7 days">
			{days.map((d, i) => (
				<div key={i} className="nk-week-col" title={`${d.minutes} min`}>
					<div className="nk-week-bar">
						<div className={`nk-week-fill${d.today ? " today" : ""}`} style={{ height: `${(d.minutes / max) * 100}%` }} />
					</div>
					<span>{d.label}</span>
				</div>
			))}
		</div>
	);
}

function fmtMinutes(m: number) {
	return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export function FocusPanel({ focus, onBack }: { focus: FocusApi; onBack: () => void }) {
	const [minutes, setMinutes] = useState(() => Number(localStorage.getItem("nook-focus-last-minutes")) || 25);
	const choose = (m: number) => {
		const v = Math.min(180, Math.max(5, m));
		setMinutes(v);
		try {
			localStorage.setItem("nook-focus-last-minutes", String(v));
		} catch {}
	};
	const streak = streakDays(focus.log);

	return (
		<div className="nk-panel">
			<PanelHeader title="Focus" icon={<Target size={14} />} onBack={onBack}>
				<button
					className={`nk-chip${focus.quietNotifications ? " on" : ""}`}
					onClick={() => focus.setQuiet(!focus.quietNotifications)}
					title="Hide notification banners during focus sessions"
				>
					<Moon size={11} /> Quiet
				</button>
			</PanelHeader>

			<div className="nk-focus">
				<FocusRing progress={focus.session ? focus.progress : 0} size={132} stroke={8}>
					<div className="nk-focus-time">{focus.session ? formatClock(focus.remainingMs) : `${minutes}:00`}</div>
					<div className="nk-meta">{focus.paused ? "Paused" : focus.running ? "Focusing" : focus.justFinished ? "Done! 🎉" : "Ready"}</div>
				</FocusRing>

				<div className="nk-focus-side">
					{focus.session ? (
						<div className="nk-row">
							<button className="nk-btn primary" onClick={focus.togglePause}>
								{focus.paused ? <Play size={13} /> : <Pause size={13} />}
								{focus.paused ? "Resume" : "Pause"}
							</button>
							<button className="nk-btn" onClick={focus.stop} title="End now (time so far still counts)">
								<Square size={12} /> End
							</button>
						</div>
					) : (
						<>
							<div className="nk-row">
								{PRESETS.map((p) => (
									<button key={p} className={`nk-chip${minutes === p ? " on" : ""}`} onClick={() => choose(p)}>
										{p}m
									</button>
								))}
							</div>
							<div className="nk-row">
								<button className="nk-icon-btn" onClick={() => choose(minutes - 5)} aria-label="5 minutes less">
									<Minus size={13} />
								</button>
								<button className="nk-btn primary grow" onClick={() => focus.start(minutes)}>
									<Play size={13} /> Start {minutes}m
								</button>
								<button className="nk-icon-btn" onClick={() => choose(minutes + 5)} aria-label="5 minutes more">
									<Plus size={13} />
								</button>
							</div>
						</>
					)}

					<div className="nk-stats">
						<div>
							<span className="nk-stat">{fmtMinutes(focus.todayMinutes)}</span>
							<span className="nk-meta">today</span>
						</div>
						<div>
							<span className="nk-stat">
								<Flame size={12} className="nk-ember" /> {streak}
							</span>
							<span className="nk-meta">day streak</span>
						</div>
					</div>
					<WeekBars log={focus.log} />
				</div>
			</div>
		</div>
	);
}
