import { useRef, useState } from "react";
import { Sparkles, Target, ClipboardList, NotebookPen, Activity, Layout, Music, ShieldCheck, Palette } from "lucide-react";

interface Feature {
	id: string;
	icon: React.ReactNode;
	title: string;
	desc: string;
	detail: string;
	color: string;
}

const features: Feature[] = [
	{
		id: "notch",
		icon: <Sparkles size={20} />,
		title: "Dynamic Notch",
		desc: "Scroll through everything",
		detail:
			"One spring-animated island at the top of your screen. Scroll to move from Focus to Spotlight, To-Do, Notes, Clipboard and more.",
		color: "#FF8A3D"
	},
	{
		id: "focus",
		icon: <Target size={20} />,
		title: "Focus Sessions",
		desc: "Timer, ring & streaks",
		detail:
			"Start a 25, 50 or 90 minute session. A progress ring stays in the closed notch, banners go quiet, and your daily minutes and streak are tracked.",
		color: "#FFC56B"
	},
	{
		id: "spotlight",
		icon: <Sparkles size={20} />,
		title: "Spotlight + AI",
		desc: "Alt + Space anywhere",
		detail:
			"Launch apps, find files, convert units, and ask Gemini with your own free key. Restart and shut down always ask before acting.",
		color: "#FF9F5A"
	},
	{
		id: "clipboard",
		icon: <ClipboardList size={20} />,
		title: "Clipboard History",
		desc: "Alt + Shift + V",
		detail:
			"Recent text and images you've copied. Search, pin the ones to keep, and click to copy again. Password-manager copies are never recorded.",
		color: "#F59E6B"
	},
	{
		id: "notes",
		icon: <NotebookPen size={20} />,
		title: "Quick Notes",
		desc: "Saves as you type",
		detail: "A tabbed scratchpad in the notch for the thought you don't want to lose. No save button, no file to find later.",
		color: "#E8A87C"
	},
	{
		id: "system",
		icon: <Activity size={20} />,
		title: "System Monitor",
		desc: "CPU, GPU, RAM, network",
		detail: "Live graphs that only run while you're looking at them, plus free space on your system drive.",
		color: "#FFB37A"
	},
	{
		id: "dock",
		icon: <Layout size={20} />,
		title: "Taskbar-Replacing Dock",
		desc: "Your pins, your order",
		detail:
			"Mirrors your real taskbar with the same pinned apps, order, icons and live previews, and hides the native one.",
		color: "#D9814F"
	},
	{
		id: "music",
		icon: <Music size={20} />,
		title: "Music & Lyrics",
		desc: "Live synced lyrics",
		detail: "Album art, playback controls, synced lyrics and a five-band visualizer for whatever is playing.",
		color: "#FF7A45"
	},
	{
		id: "privacy",
		icon: <ShieldCheck size={20} />,
		title: "Private by Default",
		desc: "Stays on your PC",
		detail: "Clipboard history lives in memory, notes and settings stay local, and keys never appear in diagnostics.",
		color: "#C9A27A"
	},
	{
		id: "themes",
		icon: <Palette size={20} />,
		title: "Ember Themes",
		desc: "Dark, light & adaptive",
		detail: "Warm Ember look by default, with light, custom and Windows-accent themes that reach every surface.",
		color: "#FFD29A"
	}

];

function FeatureCard({ feature }: { feature: Feature }) {
	const cardRef = useRef<HTMLDivElement>(null);
	const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
	const [isHovered, setIsHovered] = useState(false);

	const handleMouseMove = (e: React.MouseEvent) => {
		if (!cardRef.current) return;
		const rect = cardRef.current.getBoundingClientRect();
		setMousePos({
			x: e.clientX - rect.left,
			y: e.clientY - rect.top
		});
	};

	return (
		<div
			ref={cardRef}
			onMouseMove={handleMouseMove}
			onMouseEnter={() => setIsHovered(true)}
			onMouseLeave={() => setIsHovered(false)}
			className="relative rounded-2xl border border-white/[0.06] overflow-hidden cursor-default group"
			style={{ background: "rgba(255,255,255,0.02)" }}
		>
			{/* Spotlight glow following cursor */}
			<div
				className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
				style={{
					background: `radial-gradient(300px circle at ${mousePos.x}px ${mousePos.y}px, ${feature.color}18, transparent 70%)`
				}}
			/>

			{/* Border glow on hover */}
			<div
				className="absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
				style={{
					boxShadow: `inset 0 0 0 1px ${feature.color}30`
				}}
			/>

			<div className="relative z-10 p-5">
				{/* Icon */}
				<div
					className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-transform duration-300 group-hover:scale-110"
					style={{ background: `${feature.color}15`, color: feature.color }}
				>
					{feature.icon}
				</div>

				{/* Title */}
				<h3 className="text-[14px] font-bold text-white/90 mb-0.5">{feature.title}</h3>

				{/* Short desc - always visible */}
				<p className="text-[11px] text-white/35 mb-0">{feature.desc}</p>

				{/* Detail - reveals on hover */}
				<div
					className="overflow-hidden transition-all duration-300 ease-out"
					style={{
						maxHeight: isHovered ? "80px" : "0px",
						opacity: isHovered ? 1 : 0,
						marginTop: isHovered ? "8px" : "0px"
					}}
				>
					<p className="text-[11px] text-white/50 leading-relaxed border-t border-white/[0.06] pt-2.5">
						{feature.detail}
					</p>
				</div>
			</div>
		</div>
	);
}

export default function FeaturesApp() {
	return (
		<div className="h-full w-full bg-transparent text-white flex flex-col select-none overflow-hidden font-sans">
			{/* Header */}
			<div className="px-6 pt-5 pb-3 shrink-0">
				<div className="flex items-center gap-2.5">
					<div className="w-7 h-7 rounded-xl bg-[#FF8A3D]/15 flex items-center justify-center">
						<Sparkles size={13} className="text-[#FF8A3D]" />
					</div>
					<div>
						<h1 className="text-[16px] font-bold text-white/90">Features</h1>
						<p className="text-[10px] text-white/30">Hover to explore</p>
					</div>
				</div>
			</div>

			{/* Grid */}
			<div className="flex-1 overflow-y-auto px-6 pb-5">
				<div className="grid grid-cols-2 gap-3">
					{features.map((f) => (
						<FeatureCard key={f.id} feature={f} />
					))}
				</div>
			</div>
		</div>
	);
}
