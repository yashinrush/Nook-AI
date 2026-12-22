// UI smoke test for the notch.
//
// Starts a throwaway Vite server, opens the notch page in headless Chrome or
// Edge with Tauri's backend simulated (tauri-mock.js), drives it like a user
// (hover, wheel, trackpad gestures, clicks) and checks the things that have
// broken before. Screenshots of every view land in scripts/ui-smoke/out/.
//
//   bun run test:ui            (or: node scripts/ui-smoke/run.mjs)
//
// Exit code 0 = all checks passed. It never touches a running copy of Nook.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const OUT = path.join(HERE, "out");
const VITE_PORT = 1430;
const CDP_PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- expected
// The carousel order is read from the app's own source of truth.
function expectedOrder() {
	const src = fs.readFileSync(path.join(ROOT, "src/notchModes.ts"), "utf8");
	const body = src.match(/CAROUSEL_ORDER[^=]*=\s*\[([\s\S]*?)\]/)[1];
	// The mock has no media playing, so Music isn't in the carousel.
	return [...body.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]).filter((m) => m !== "music");
}
// Command Center buttons that were removed on purpose and must not return.
// Matched against tooltips, and bells are also caught by their icon since the
// old notification-center button had no tooltip.
const FORBIDDEN_BUTTONS = [/notification cent(er|re)/i, /battery saver/i];
const BELL_ICONS = '.lucide-bell, .lucide-bell-off, .lucide-bell-ring, path[d^="M18 8A6 6 0 0 0 6 8"]';

// ---------------------------------------------------------------- plumbing
function findBrowser() {
	const candidates = [
		process.env.CHROME_PATH,
		"C:/Program Files/Google/Chrome/Application/chrome.exe",
		"C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
		"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
		"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
	].filter(Boolean);
	const found = candidates.find((p) => fs.existsSync(p));
	if (!found) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");
	return found;
}

async function waitFor(url, label, tries = 60) {
	for (let i = 0; i < tries; i++) {
		try {
			const res = await fetch(url);
			if (res.ok) return res;
		} catch {}
		await sleep(250);
	}
	throw new Error(`${label} did not start (${url})`);
}

class Cdp {
	constructor(wsUrl) {
		this.ws = new WebSocket(wsUrl);
		this.seq = 0;
		this.pending = new Map();
		this.errors = [];
		this.ws.onmessage = (m) => {
			const msg = JSON.parse(m.data);
			if (msg.id && this.pending.has(msg.id)) {
				const p = this.pending.get(msg.id);
				this.pending.delete(msg.id);
				msg.error ? p.rej(new Error(`${p.method}: ${msg.error.message}`)) : p.res(msg.result);
			} else if (msg.method === "Runtime.exceptionThrown") {
				const d = msg.params.exceptionDetails;
				this.errors.push((d.exception?.description || d.text || "").split("\n")[0]);
			} else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
				this.errors.push(msg.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
			}
		};
	}
	open() {
		return new Promise((r) => (this.ws.onopen = r));
	}
	send(method, params = {}) {
		const id = ++this.seq;
		this.ws.send(JSON.stringify({ id, method, params }));
		return new Promise((res, rej) => this.pending.set(id, { res, rej, method }));
	}
	async eval(expr) {
		const r = await this.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
		return r.result.value;
	}
}

// ---------------------------------------------------------------- the test
const results = [];
function check(name, ok, detail = "") {
	results.push({ name, ok, detail });
	console.log(`${ok ? "  ✓" : "  ✗"} ${name}${detail ? `  (${detail})` : ""}`);
}

async function main() {
	fs.rmSync(OUT, { recursive: true, force: true });
	fs.mkdirSync(OUT, { recursive: true });

	const vite = spawn(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "--port", String(VITE_PORT), "--strictPort"], {
		cwd: ROOT,
		stdio: "ignore",
	});
	const browser = spawn(findBrowser(), [
		"--headless=new", `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${path.join(OUT, ".profile")}`,
		"--hide-scrollbars", "--no-first-run", "about:blank",
	], { stdio: "ignore" });

	let cdp;
	try {
		await waitFor(`http://localhost:${VITE_PORT}/index.html`, "Vite");
		const targets = await (await waitFor(`http://127.0.0.1:${CDP_PORT}/json/list`, "Browser")).json();
		cdp = new Cdp(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
		await cdp.open();
		await run(cdp);
	} finally {
		try { await cdp?.send("Browser.close"); } catch {}
		browser.kill();
		vite.kill();
	}

	const failed = results.filter((r) => !r.ok);
	console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: ${path.relative(ROOT, OUT)}`);
	process.exit(failed.length ? 1 : 0);
}

async function run(cdp) {
	const STATE = `(() => {
		const n = document.querySelector('.nook[data-mode]');
		const r = n.getBoundingClientRect();
		// Anything drawn below the notch's bottom edge is leaking out of it.
		const leaks = [...n.querySelectorAll('[class*="drawer-expanded"], .nk-panel')]
			.filter((el) => el.getBoundingClientRect().bottom > r.bottom + 1)
			.map((el) => el.className.split(' ')[0] + '@' + Math.round(el.getBoundingClientRect().bottom) + '>' + Math.round(r.bottom) + ' t=' + Math.round(el.getBoundingClientRect().top) + ' h=' + Math.round(el.getBoundingClientRect().height));
		return { mode: n.dataset.mode, x: r.x + r.width / 2, top: r.y, w: Math.round(r.width), h: Math.round(r.height), leaks };
	})()`;
	const state = () => cdp.eval(STATE);
	// Waits until the notch stops resizing, so layout checks never run mid-animation.
	const settled = async () => {
		// Stable size for ~400ms (4 readings), up to ~4s.
		let prev = await state();
		let stable = 0;
		for (let i = 0; i < 40 && stable < 4; i++) {
			await sleep(100);
			const cur = await state();
			stable = cur.w === prev.w && cur.h === prev.h && cur.mode === prev.mode ? stable + 1 : 0;
			prev = cur;
		}
		return prev;
	};
	const mouse = (type, x, y, extra = {}) => cdp.send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...extra });
	const wheel = (x, y, deltaY) => mouse("mouseWheel", x, y, { deltaX: 0, deltaY });
	const shot = async (name) => {
		const { data } = await cdp.send("Page.captureScreenshot", { format: "png", clip: { x: 200, y: 0, width: 600, height: 420, scale: 1 } });
		fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, "base64"));
	};
	const goTo = async (mode) => {
		for (let i = 0; i < 14; i++) {
			const s = await state();
			if (s.mode === mode) return true;
			await wheel(s.x, s.top + 18, 120);
			await sleep(800);
		}
		return false;
	};

	await cdp.send("Page.enable");
	await cdp.send("Runtime.enable");
	await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 560, deviceScaleFactor: 1, mobile: false });
	await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: fs.readFileSync(path.join(HERE, "tauri-mock.js"), "utf8") });
	await cdp.send("Page.navigate", { url: `http://localhost:${VITE_PORT}/index.html` });
	// Wait for the notch to mount instead of a fixed delay: the first Vite run
	// after an install (and CI's cold machines) can take much longer.
	for (let i = 0; i < 150 && !(await cdp.eval(`!!document.querySelector('.nook[data-mode]')`)); i++) await sleep(200);
	await sleep(1500);

	let s = await state();
	check("notch renders", s.w > 0, `${s.mode} ${s.w}x${s.h}`);
	// The notch slides up into place on startup; on slow machines (CI) that can
	// take a while. Wait until it rests at the top edge, hover it there, and let
	// it finish expanding before sending any wheel events.
	for (let i = 0; i < 50 && s.top > 2; i++) {
		await mouse("mouseMoved", s.x, s.top + 15);
		await sleep(200);
		s = await state();
	}
	await mouse("mouseMoved", s.x, s.top + 15);
	s = await settled();

	// 1. Carousel order: one mouse-wheel notch = one view, in CAROUSEL_ORDER.
	const order = expectedOrder();
	const start = order.indexOf("status");
	const expected = [...order.slice(start + 1), ...order.slice(0, start + 1)];
	const seen = [];
	const leaks = [];
	for (let i = 0; i < expected.length; i++) {
		s = await settled();
		await wheel(s.x, s.top + 18, 120);
		await sleep(500);
		s = await settled();
		seen.push(s.mode);
		if (s.leaks.length) leaks.push(`${s.mode}: ${s.leaks.join(",")}`);
		await shot(`${String(i + 1).padStart(2, "0")}-${s.mode}`);
		await sleep(300);
	}
	check("carousel follows CAROUSEL_ORDER from Status", JSON.stringify(seen) === JSON.stringify(expected),
		seen.join(" → "));
	check("Focus → Spotlight → To-Do right after Status", seen.slice(0, 3).join(",") === "focus,spotlight,todo", seen.slice(0, 3).join(","));
	check("no panel draws outside the notch", leaks.length === 0, leaks.join("; "));

	// 2. A trackpad swipe (many small decaying deltas, with inertia) moves exactly one view.
	await goTo("todo");
	s = await state();
	for (let i = 0; i < 60; i++) {
		await wheel(s.x, s.top + 18, Math.max(2, 14 - i * 0.22));
		await sleep(16);
	}
	await sleep(900);
	const after = (await state()).mode;
	const next = order[(order.indexOf("todo") + 1) % order.length];
	check("trackpad gesture moves one view", after === next, `todo → ${after}`);

	// 3. Wheel over a scrollable list scrolls it instead of switching views.
	if (await goTo("clipboard")) {
		const list = await cdp.eval(`(() => { const r = document.querySelector('.nk-list').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
		for (let i = 0; i < 3; i++) { await wheel(list.x, list.y, 100); await sleep(250); }
		await sleep(400);
		const top = await cdp.eval(`document.querySelector('.nk-list').scrollTop`);
		check("wheel scrolls lists, not the carousel", top > 0 && (await state()).mode === "clipboard", `scrollTop ${Math.round(top)}`);
	} else check("wheel scrolls lists, not the carousel", false, "could not reach Clipboard");

	// 4. The notch stays open when it shrinks under a still pointer (Calendar → Command Center).
	if (await goTo("calendar")) {
		await mouse("mouseMoved", s.x, 265); // low in the tall Calendar panel
		await sleep(300);
		s = await state();
		await wheel(s.x, 265, 120);
		await sleep(900);
		s = await state();
		check("notch stays open while scrolling to a smaller view", s.mode === "command-center" && s.h > 100, `${s.mode} ${s.w}x${s.h}`);
		await mouse("mouseMoved", s.x, s.top + 18);
	} else check("notch stays open while scrolling to a smaller view", false, "could not reach Calendar");

	// 5. Command Center: buttons fit and removed ones stay removed.
	if (await goTo("command-center")) {
		await shot("command-center");
		const cc = await cdp.eval(`(() => {
			const panel = document.querySelector('.nook[data-mode]').getBoundingClientRect();
			const btns = [...document.querySelectorAll('.cc-circular-btn')];
			return {
				titles: btns.map((b) => b.title || ''),
				untitled: btns.filter((b) => !b.title).length,
				bells: document.querySelectorAll('.nook ' + ${JSON.stringify(BELL_ICONS)}.split(', ').join(', .nook ')).length,
				overflow: btns.filter((b) => b.getBoundingClientRect().right > panel.right - 4).length,
			};
		})()`);
		const forbidden = cc.titles.filter((t) => FORBIDDEN_BUTTONS.some((re) => re.test(t)));
		check("removed Command Center buttons stay removed", forbidden.length === 0, forbidden.join(", "));
		check("no bell icons in the notch", cc.bells === 0, `${cc.bells} found`);
		check("Command Center buttons fit inside the notch", cc.overflow === 0, `${cc.titles.length} buttons`);
		check("every Command Center button has a tooltip", cc.untitled === 0, `${cc.untitled} without`);
	}

	// 6. Focus: a running session shows its ring in the closed notch.
	if (await goTo("focus")) {
		const startBtn = await cdp.eval(`(() => { const b = [...document.querySelectorAll('.nk-btn.primary')].find((b) => /Start/.test(b.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
		if (startBtn) {
			await mouse("mousePressed", startBtn.x, startBtn.y, { button: "left", clickCount: 1 });
			await mouse("mouseReleased", startBtn.x, startBtn.y, { button: "left", clickCount: 1 });
		}
		await sleep(1200);
		await shot("focus-running");
		const back = await cdp.eval(`(() => { const b = document.querySelector('.nk-header button[title="Back"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
		if (back) {
			await mouse("mousePressed", back.x, back.y, { button: "left", clickCount: 1 });
			await mouse("mouseReleased", back.x, back.y, { button: "left", clickCount: 1 });
		}
		await sleep(400);
		await mouse("mouseMoved", 20, 540);
		await sleep(1500);
		await shot("focus-closed-notch");
		const pill = await cdp.eval(`(() => { const p = document.querySelector('.nk-focus-pill'); const c = p?.querySelector('.nk-ring-fill'); return { pill: !!p, ringStroke: c ? getComputedStyle(c).stroke : null }; })()`);
		check("focus ring shows in the closed notch", pill.pill && pill.ringStroke && pill.ringStroke !== "none", pill.ringStroke || "missing");
	}

	const errors = [...new Set(cdp.errors)];
	check("no errors in the console", errors.length === 0, errors.slice(0, 3).join(" | "));
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
