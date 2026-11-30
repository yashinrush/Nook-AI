// Regenerates the README screenshots in docs/screenshots/.
//
// Renders the real notch UI (same simulated backend as the smoke test) over
// Nook's Ember Dusk wallpaper at 2x, with sample notes, clipboard items and
// focus history so every panel looks lived-in.
//
//   bun run screenshots      (or: node scripts/ui-smoke/screenshots.mjs)

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const OUT = path.join(ROOT, "docs/screenshots");
const VITE_PORT = 1431;
const CDP_PORT = 9334;
const WALLPAPER = "/website/src/assets/wallpaper-ember-dusk.jpg";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ASSETS = path.join(HERE, "assets");
const dataUrl = (file) =>
	`data:image/${file.endsWith(".png") ? "png" : "jpeg"};base64,${fs.readFileSync(path.join(ASSETS, file)).toString("base64")}`;

// Original sample art (scripts/ui-smoke/make-assets.py), never real logos or albums.
const DOCK_APPS = [
	["File Explorer", "files", true],
	["Browser", "browser", true],
	["Code", "code", true],
	["Music", "music", true],
	["Mail", "mail", false],
	["Photos", "photos", false],
	["Terminal", "terminal", true],
].map(([name, icon, running], i) => ({ name, path: `C:\\Apps\\${name}.exe`, icon: dataUrl(`icon-${icon}.png`), is_running: running, is_pinned: true, hwnd: running ? 1000 + i : undefined }));

// Sample content so the panels aren't empty.
const SEED = `(() => {
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const log = {}; [50, 95, 25, 120, 75, 140, 60].forEach((m, i) => (log[day(6 - i)] = m));
  localStorage.setItem('nook-focus-log', JSON.stringify(log));
  localStorage.setItem('nook-quick-notes', JSON.stringify([
    { id: '1', text: 'Launch checklist\\n- Record the focus mode demo\\n- Update screenshots in the README\\n- Ship 1.5 to the beta channel\\n\\nIdea: weekly focus summary on Sundays', updatedAt: Date.now() },
    { id: '2', text: 'Groceries', updatedAt: Date.now() },
  ]));
  localStorage.setItem('nook-todos', JSON.stringify([
    { id: '1', text: 'Review pull requests', completed: true, createdAt: Date.now() - 4e6 },
    { id: '2', text: 'Write release notes', completed: true, createdAt: Date.now() - 3e6 },
    { id: '3', text: 'Design the focus streak badge', completed: false, createdAt: Date.now() - 2e6 },
    { id: '4', text: 'Reply to beta testers', completed: false, createdAt: Date.now() - 1e6 },
  ]));
})();`;

function findBrowser() {
	const c = [
		process.env.CHROME_PATH,
		"C:/Program Files/Google/Chrome/Application/chrome.exe",
		"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
		"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
	].filter(Boolean);
	const found = c.find((p) => fs.existsSync(p));
	if (!found) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");
	return found;
}
async function waitFor(url) {
	for (let i = 0; i < 60; i++) {
		try { const r = await fetch(url); if (r.ok) return r; } catch {}
		await sleep(250);
	}
	throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
	fs.mkdirSync(OUT, { recursive: true });
	const vite = spawn(process.execPath, [path.join(ROOT, "node_modules/vite/bin/vite.js"), "--port", String(VITE_PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
	const browser = spawn(findBrowser(), ["--headless=new", `--remote-debugging-port=${CDP_PORT}`,
		`--user-data-dir=${path.join(HERE, "out", ".profile-shots")}`, "--hide-scrollbars", "--no-first-run", "about:blank"], { stdio: "ignore" });
	try {
		await waitFor(`http://localhost:${VITE_PORT}/index.html`);
		const targets = await (await waitFor(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
		const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
		await new Promise((r) => (ws.onopen = r));
		let seq = 0;
		const pending = new Map();
		ws.onmessage = (m) => { const x = JSON.parse(m.data); if (x.id && pending.has(x.id)) { const p = pending.get(x.id); pending.delete(x.id); x.error ? p[1](new Error(x.error.message)) : p[0](x.result); } };
		const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
		const evalJs = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
		const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...extra });
		const click = async (x, y) => { await mouse("mousePressed", x, y, { button: "left", clickCount: 1 }); await mouse("mouseReleased", x, y, { button: "left", clickCount: 1 }); };
		const state = () => evalJs(`(() => { const n = document.querySelector('.nook[data-mode]'); const r = n.getBoundingClientRect(); return { mode: n.dataset.mode, x: r.x + r.width / 2, top: r.y, w: r.width, h: r.height }; })()`);
		const goTo = async (mode) => {
			for (let i = 0; i < 14; i++) {
				const s = await state();
				if (s.mode === mode) break;
				await mouse("mouseWheel", s.x, s.top + 18, { deltaX: 0, deltaY: 120 });
				await sleep(800);
			}
			await sleep(900);
			return state();
		};
		// Crop around the notch with even margins, at 2x.
		const shot = async (name, pad = 36, minW = 560) => {
			const s = await state();
			const w = Math.max(minW, s.w + pad * 2);
			const h = s.h + pad + 4;
			const { data } = await send("Page.captureScreenshot", { format: "png", clip: { x: Math.round(s.x - w / 2), y: 0, width: Math.round(w), height: Math.round(h), scale: 1 } });
			fs.writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, "base64"));
			console.log("  ✓", `docs/screenshots/${name}.png`);
		};

		await send("Page.enable");
		await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 600, deviceScaleFactor: 2, mobile: false });
		await send("Page.addScriptToEvaluateOnNewDocument", { source: fs.readFileSync(path.join(HERE, "tauri-mock.js"), "utf8") + "\n" + SEED });
		await send("Page.navigate", { url: `http://localhost:${VITE_PORT}/index.html` });
		await sleep(5000);
		await evalJs(`(() => { const s = document.createElement('style'); s.textContent = 'html, body { background: #0b0a09 url(${WALLPAPER}) center 70% / cover no-repeat !important; }'; document.head.appendChild(s); return true; })()`);
		await sleep(800);

		let s = await state();
		await mouse("mouseMoved", s.x, s.top + 15);
		await sleep(900);

		for (const [mode, name] of [
			["spotlight", "spotlight"], ["todo", "todo"], ["notes", "notes"],
			["clipboard", "clipboard"], ["system", "system"], ["calendar", "calendar"], ["command-center", "command-center"],
		]) {
			await goTo(mode);
			if (mode === "system") await sleep(2500); // let the graphs fill
			await shot(name);
		}

		// Focus running, then the ring in the closed notch.
		// A 25-minute session that's 11 minutes in, delivered the way another
		// window would sync it, so the ring shows real progress.
		await goTo("focus");
		await evalJs(`(() => { const now = Date.now(); const s = JSON.stringify({ durationMs: 25 * 60e3, endsAt: now + 14 * 60e3, pausedRemaining: null, startedAt: now - 11 * 60e3 }); localStorage.setItem('nook-focus-session', s); window.__emit('settings-changed', { key: 'nook-focus-session', value: s }); return true; })()`);
		await sleep(1200);
		await shot("focus-running");
		// Wide hero for the top of the README: the whole "desktop".
		{
			const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 90, clip: { x: 0, y: 0, width: 1100, height: 460, scale: 1 } });
			fs.writeFileSync(path.join(OUT, "hero.jpg"), Buffer.from(data, "base64"));
			console.log("  ✓", "docs/screenshots/hero.jpg");
		}
		const back = await evalJs(`(() => { const r = document.querySelector('.nk-header button[title="Back"]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
		await click(back.x, back.y);
		await sleep(400);
		await mouse("mouseMoved", 20, 590);
		await sleep(1500);
		await shot("focus-closed", 40, 420);

		// ---- Phase 2: mascot eyes, status and music (fresh page with eyes on).
		const wallpaperCss = `(() => { const s = document.createElement('style'); s.textContent = 'html, body { background: #0b0a09 url(${WALLPAPER}) center 70% / cover no-repeat !important; }'; document.head.appendChild(s); return true; })()`;
		await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('nook-mascot-eyes-enabled', 'true'); localStorage.removeItem('nook-focus-session');" });
		await send("Page.navigate", { url: `http://localhost:${VITE_PORT}/index.html` });
		await sleep(5000);
		await evalJs(wallpaperCss);
		// The notch finishes its intro on first hover; then leave so it rests.
		s = await state();
		await mouse("mouseMoved", s.x, s.top + 15);
		await sleep(1200);
		await mouse("mouseMoved", 20, 590);
		await sleep(1500);
		await shot("eyes", 40, 420);

		const cover = dataUrl("album-cover.jpg");
		await evalJs(`(() => { window.__emit('media-update', { title: 'Paper Sky', artist: 'Lumen Coast', is_playing: true, has_media: true, artwork: [${JSON.stringify(cover)}], position_ms: 72000, duration_ms: 214000, seek_enabled: true, position_updated_at: Date.now() }); return true; })()`);
		await mouse("mouseMoved", 20, 590);
		await sleep(2000);
		await shot("music-compact", 40, 420);
		s = await state();
		await mouse("mouseMoved", s.x, s.top + 15);
		await sleep(1500);
		await shot("music");

		// ---- Phase 3: the dock.
		await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__mockResults.load_pinned_apps = () => ${JSON.stringify(DOCK_APPS)}; window.__mockResults.get_active_windows = () => ${JSON.stringify(DOCK_APPS.filter((a) => a.is_running))}; window.__mockResults.get_dock_mode_for_window = () => 'fixed'; window.__mockResults.get_app_icon = () => null;` });
		await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 240, deviceScaleFactor: 2, mobile: false });
		await send("Page.navigate", { url: `http://localhost:${VITE_PORT}/dock.html` });
		await sleep(6000);
		await evalJs(wallpaperCss.replace("center 70%", "center 92%"));
		await sleep(800);
		const dock = await evalJs(`(() => { const d = document.querySelector('.dock'); if (!d) return null; const r = d.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
		if (dock && dock.w > 0) {
			const pad = 28;
			const { data } = await send("Page.captureScreenshot", { format: "png", clip: { x: Math.max(0, dock.x - pad), y: Math.max(0, dock.y - pad), width: dock.w + pad * 2, height: Math.min(240 - Math.max(0, dock.y - pad), dock.h + pad * 2), scale: 1 } });
			fs.writeFileSync(path.join(OUT, "dock.png"), Buffer.from(data, "base64"));
			console.log("  ✓", "docs/screenshots/dock.png");
		} else {
			console.log("  ✗ dock not found");
		}

		try { await send("Browser.close"); } catch {}
	} finally {
		browser.kill();
		vite.kill();
	}
}

main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
