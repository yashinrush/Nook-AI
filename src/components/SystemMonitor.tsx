import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Activity, ArrowDown, ArrowUp, Cpu, Gauge, HardDrive, MemoryStick } from "lucide-react";
import { PanelHeader } from "./panelKit";

interface SystemStats {
	cpu: number | null;
	mem_used: number;
	mem_total: number;
	gpu: number | null;
	net_down: number | null;
	net_up: number | null;
	disk_used: number;
	disk_total: number;
}

const HISTORY = 40;

export function formatBytes(n: number, perSecond = false) {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let i = 0;
	while (n >= 1024 && i < units.length - 1) {
		n /= 1024;
		i++;
	}
	return `${n >= 100 || i === 0 ? n.toFixed(0) : n.toFixed(1)} ${units[i]}${perSecond ? "/s" : ""}`;
}

/** Polls system_stats once a second while mounted; keeps a short history. */
export function useSystemStats(enabled = true) {
	const [stats, setStats] = useState<SystemStats | null>(null);
	const [history, setHistory] = useState<{ cpu: number[]; gpu: number[]; mem: number[]; down: number[]; up: number[] }>({
		cpu: [],
		gpu: [],
		mem: [],
		down: [],
		up: []
	});
	useEffect(() => {
		if (!enabled) return;
		let disposed = false;
		const push = (arr: number[], v: number | null | undefined) => (v == null ? arr : [...arr, v].slice(-HISTORY));
		const poll = () =>
			invoke<SystemStats>("system_stats")
				.then((s) => {
					if (disposed) return;
					setStats(s);
					setHistory((h) => ({
						cpu: push(h.cpu, s.cpu),
						gpu: push(h.gpu, s.gpu),
						mem: push(h.mem, s.mem_total ? (s.mem_used / s.mem_total) * 100 : null),
						down: push(h.down, s.net_down),
						up: push(h.up, s.net_up)
					}));
				})
				.catch(() => {});
		// CPU and network rates need two samples, so take the second one quickly
		// instead of showing empty graphs for the first second.
		poll();
		const quick = setTimeout(poll, 300);
		const id = setInterval(poll, 1000);
		return () => {
			disposed = true;
			clearTimeout(quick);
			clearInterval(id);
		};
	}, [enabled]);
	return { stats, history };
}

function Sparkline({ values: raw, max = 100, className = "" }: { values: number[]; max?: number; className?: string }) {
	const w = 120;
	const h = 30;
	if (raw.length === 0) return <svg className={`nk-spark ${className}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" />;
	// Until there's a full history, extend the first reading to the left so the
	// graph spans the tile instead of starting as a sliver at the right edge.
	const values = raw.length < HISTORY ? [...Array(HISTORY - raw.length).fill(raw[0]), ...raw] : raw;
	const top = Math.max(max, ...values) || 1;
	const step = w / (HISTORY - 1);
	const offset = (HISTORY - values.length) * step;
	const pts = values.map((v, i) => `${(offset + i * step).toFixed(1)},${(h - 1 - (v / top) * (h - 2)).toFixed(1)}`);
	return (
		<svg className={`nk-spark ${className}`} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden>
			<polygon className="nk-spark-area" points={`${pts[0].split(",")[0]},${h} ${pts.join(" ")} ${w},${h}`} />
			<polyline className="nk-spark-line" points={pts.join(" ")} fill="none" vectorEffect="non-scaling-stroke" />
		</svg>
	);
}

function Tile({
	icon,
	label,
	value,
	detail,
	values,
	max
}: {
	icon: React.ReactNode;
	label: string;
	value: string;
	detail?: string;
	values: number[];
	max?: number;
}) {
	return (
		<div className="nk-tile">
			<div className="nk-tile-head">
				{icon}
				<span>{label}</span>
				<strong>{value}</strong>
			</div>
			<Sparkline values={values} max={max} />
			{detail && <div className="nk-meta">{detail}</div>}
		</div>
	);
}

const pct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v)}%`);

export function SystemMonitor({ onBack }: { onBack: () => void }) {
	const { stats, history } = useSystemStats();
	const memPct = stats?.mem_total ? (stats.mem_used / stats.mem_total) * 100 : null;
	const diskPct = stats?.disk_total ? (stats.disk_used / stats.disk_total) * 100 : 0;
	const netMax = Math.max(64 * 1024, ...history.down, ...history.up);

	return (
		<div className="nk-panel">
			<PanelHeader title="System" icon={<Activity size={14} />} onBack={onBack}>
				{stats && (
					<span className="nk-meta" title="System drive">
						<HardDrive size={11} /> {formatBytes(stats.disk_total - stats.disk_used)} free
					</span>
				)}
			</PanelHeader>
			<div className="nk-tiles">
				<Tile icon={<Cpu size={12} />} label="CPU" value={pct(stats?.cpu)} values={history.cpu} />
				<Tile
					icon={<Gauge size={12} />}
					label="GPU"
					value={stats && stats.gpu == null ? "n/a" : pct(stats?.gpu)}
					values={history.gpu}
				/>
				<Tile
					icon={<MemoryStick size={12} />}
					label="Memory"
					value={pct(memPct)}
					detail={stats ? `${formatBytes(stats.mem_used)} of ${formatBytes(stats.mem_total)}` : undefined}
					values={history.mem}
				/>
				<div className="nk-tile">
					<div className="nk-tile-head">
						<Activity size={12} />
						<span>Network</span>
					</div>
					<div className="nk-net">
						<Sparkline values={history.down} max={netMax} />
						<Sparkline values={history.up} max={netMax} className="alt" />
					</div>
					<div className="nk-meta nk-net-legend">
						<span>
							<ArrowDown size={10} /> {stats?.net_down != null ? formatBytes(stats.net_down, true) : "–"}
						</span>
						<span className="alt">
							<ArrowUp size={10} /> {stats?.net_up != null ? formatBytes(stats.net_up, true) : "–"}
						</span>
					</div>
				</div>
			</div>
			<div className="nk-disk" title="System drive usage">
				<div className="nk-disk-fill" style={{ width: `${diskPct}%` }} />
			</div>
		</div>
	);
}
