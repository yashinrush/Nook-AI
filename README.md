<div align="center">

<img src="docs/logo.png" width="160" alt="Nook logo" />

<br />

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/wordmark-dark.png" />
  <img src="docs/wordmark-light.png" height="48" alt="Nook" />
</picture>

**A notch and a dock for Windows. Focus, Spotlight, clipboard, notes and more, one scroll away.**

<br />

[![Latest release](https://shieldcn.dev/github/release/yashinrush/Nook-AI.svg?logo=lu:Tag)](https://github.com/yashinrush/Nook-AI/releases/latest)
[![Downloads](https://shieldcn.dev/github/downloads/yashinrush/Nook-AI.svg?logo=lu:Download)](https://github.com/yashinrush/Nook-AI/releases)
[![License](https://shieldcn.dev/github/license/yashinrush/Nook-AI.svg?logo=lu:Scale)](LICENSE)
![Platform](https://shieldcn.dev/badge/platform-Windows.svg?logo=ri:FaWindows)

[**Download**](https://github.com/yashinrush/Nook-AI/releases/latest) &nbsp;·&nbsp; [Features](#features) &nbsp;·&nbsp; [Multiple monitors](#multiple-monitors) &nbsp;·&nbsp; [Settings](SETTINGS.md) &nbsp;·&nbsp; [Build from source](#build-from-source)

<br />

<img src="docs/screenshots/hero.jpg" width="820" alt="Nook's notch showing a focus session on the Ember Dusk wallpaper" />

</div>

<br />

Nook is a dynamic island and dock for Windows. It is maintained independently by Yashinrush, with its own features, look and direction: focus sessions, Spotlight with AI, clipboard history, quick notes, a system monitor, synced lyrics and a to-do list, all wrapped in the warm **Ember** theme.

## Features

- **A notch that does things.** Music, quick controls, system stats, and a calendar in one spring-animated island at the top of your screen.
- **A dock that replaces your taskbar.** It mirrors your real taskbar (same pinned apps, same order, real icons and names) and hides the native one.
- **Native where it counts.** The system tray opens the actual Windows flyout, and Quit ends an app the way Task Manager's End task does.
- **Yours to shape.** Themes, three visibility modes, per-monitor placement, and every option in a plain `settings.json` you can edit live.
- **Built for getting things done.** Focus sessions, clipboard history, quick notes, and a live system monitor, all one scroll away.
- **Light on the system.** Audio capture, cursor tracking, and thumbnail work pause themselves when nothing needs them.

## The Notch

A notch at the top of your screen that adapts to what you're doing. Scroll or swipe to move between views, or pin it in place like a hardware notch. From the resting Status view, scrolling goes **Focus → Spotlight → To-Do → Notes → Clipboard → Shelf → System → Calendar → Command Center**, one view per scroll.

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/focus-running.png" alt="Focus session with a progress ring, today's total and a 7-day chart" /><br /><b>Focus</b>: sessions, streaks, quiet banners</td>
    <td align="center" width="50%"><img src="docs/screenshots/spotlight.png" alt="Spotlight search with apps, clipboard and AI results" /><br /><b>Spotlight</b>: apps, files and AI (<kbd>Alt</kbd>+<kbd>Space</kbd>)</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/clipboard.png" alt="Clipboard history with a pinned item and search" /><br /><b>Clipboard</b>: search, pin, copy again (<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd>)</td>
    <td align="center"><img src="docs/screenshots/notes.png" alt="Quick notes with two tabs" /><br /><b>Notes</b>: a scratchpad that saves as you type</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/system.png" alt="System monitor with CPU, GPU, memory and network graphs" /><br /><b>System</b>: live CPU, GPU, memory and network</td>
    <td align="center"><img src="docs/screenshots/todo.png" alt="To-do list with today's progress" /><br /><b>To-Do</b>: today's tasks at a glance</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/calendar.png" alt="Calendar month view with timer and stopwatch" /><br /><b>Calendar</b>: month view, timer and stopwatch</td>
    <td align="center"><img src="docs/screenshots/command-center.png" alt="Command Center with Wi-Fi, Bluetooth, volume and brightness" /><br /><b>Command Center</b>: Wi-Fi, Bluetooth, volume, brightness</td>
  </tr>
</table>

### Music

Whatever is playing shows up in the notch: album art with a glow, a live visualizer, seek bar and controls, and synced lyrics one tap away.

<table>
  <tr>
    <td align="center" width="62%"><img src="docs/screenshots/music.png" alt="Expanded music player with album art, seek bar and controls" /><br />Hover for the full player</td>
    <td align="center" width="38%"><img src="docs/screenshots/music-compact.png" alt="Closed notch with visualizer, clock and album art" /><br />At rest: visualizer, clock and cover</td>
  </tr>
</table>

### The closed notch

At rest the notch is just a clock, and it can show a little more:

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/eyes.png" alt="Closed notch with mascot eyes next to the clock" /><br /><b>Mascot eyes</b> that blink and watch your cursor near the notch<br /><sub>Command Center › eye button</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/focus-closed.png" alt="Closed notch showing a focus ring and countdown next to the clock" /><br /><b>Focus ring</b> and countdown while a session runs</td>
  </tr>
</table>

<br />

| Mode | What it does |
| --- | --- |
| **Music** | Album art, track info, playback controls, live synced lyrics, and a visualizer that reacts to five frequency bands. |
| **Command Center** | Wi-Fi, Bluetooth, Do Not Disturb, volume, and brightness without opening Windows Settings. |
| **Status** | Battery (hidden automatically on desktops without one) and weather, in a layout you choose. |
| **Calendar** | A month view with a built-in timer and stopwatch. |
| **Focus** | Timed focus sessions with a progress ring in the closed notch, optional notification silencing, today's total, a 7-day chart, and a streak. |
| **Clipboard** | Recent text and images you've copied. Search, pin, and click to copy again. Opens anywhere with **Alt + Shift + V**. |
| **Notes** | A tabbed scratchpad that saves as you type. |
| **System** | Live CPU, GPU, memory, and network graphs, plus free space on your system drive. |
| **Spotlight** | Search apps and files, run quick commands, or ask Gemini (bring your own free API key). Opens with **Alt + Space**. |

Focus, Clipboard, Notes, and System can each be hidden in **Settings › Notch › Nook Panels**, and both shortcuts can be changed or turned off there.

**Privacy:** clipboard history is kept in memory only. Only items you pin are saved to disk, and copies that password managers mark as private are never recorded. You can turn recording off entirely.

Width, height, corner radius, and position each animate on their own spring, so every transition feels physical.

**Visibility modes** (Settings › Notch):

| Mode | Behavior |
| --- | --- |
| **Fixed** | Always visible, even over fullscreen apps, like a real hardware notch. |
| **Smart** | Hides when another window overlaps it and reveals on hover. |
| **Peek** | Hidden until the cursor reaches the top edge, or a media event or notification arrives. |

In Smart and Peek the notch stays fully clickable when it's revealed. Only a thin strip at the very edge of the screen stays click-through, so it never swallows input meant for a screenshot tool or a game. The notch never reserves desktop space, so it can't leave a gap above maximized windows.

## The Dock

A taskbar that moves. Drag icons to reorder, hover for window previews, and right-click for a context menu that always opens above the dock.

<div align="center">
<img src="docs/screenshots/dock.png" width="620" alt="The Nook dock with the Nook start button, search, calendar and pinned apps" />
</div>

<br />

- **Your taskbar, mirrored.** On first launch Nook imports the apps pinned to your Windows taskbar, in the same order, including File Explorer, Discord, and Microsoft Store apps.
- **Real icons and names.** Windows Settings shows its gear and Task Manager is called "Task Manager", not `taskmgr`.
- **Pinned and running, separated.** A divider marks the split by default. Turn on **Mix Pinned & Running** to drag any icon anywhere.
- **Quit means quit.** Right-click › Quit ends the app like End task in Task Manager.
- **Search built in.** A search icon beside Start opens Windows Search.
- **Native tray.** The tray button opens the real Windows hidden-icons flyout under the notch.

Dock visibility uses the same **Fixed**, **Smart**, and **Peek** modes as the notch. Fixed reserves screen space like a normal taskbar, Smart hides when a window overlaps it, and Peek stays out of the way until you approach the bottom edge.

## Multiple monitors

The dock and the notch each have a **Show On** setting, chosen separately in Settings:

| Show On | Result |
| --- | --- |
| **Primary Monitor** | Shown on your primary display only. This is the default. |
| **All Monitors** | Every connected display gets its own copy. |
| **Specific Monitor** | Pinned to one display you choose from a list. |

Because the two are independent, the same app can look very different from one machine to the next:

- **Dock and notch on every monitor.** Each screen looks the same, and each dock reserves its own space at the bottom.
- **Dock on the primary only.** The other screens have no taskbar at all, since the Windows taskbar is hidden on every monitor while Nook's dock is on. Maximized windows there use the full screen.
- **Notch on one screen, dock on another.** Works fine, and each one follows its own visibility mode.
- **Dock turned off.** The native Windows taskbar comes back on every monitor.

Extra monitors get their own windows, so **All Monitors** uses somewhat more CPU and memory than a single display. If you're on a low-power machine, keep **Show On** on one monitor.

## Wallpapers

Nook comes with four original Ember wallpapers (2560 × 1440), free to use however you like: **Ember Dusk**, **Dunes**, **Night Owl** and **Molten**. They're in [`website/src/assets`](website/src/assets) as `wallpaper-*.jpg`.

<table>
  <tr>
    <td><img src="website/src/assets/wallpaper-ember-dusk.jpg" alt="Ember Dusk wallpaper" /></td>
    <td><img src="website/src/assets/wallpaper-dunes.jpg" alt="Dunes wallpaper" /></td>
    <td><img src="website/src/assets/wallpaper-night-owl.jpg" alt="Night Owl wallpaper" /></td>
    <td><img src="website/src/assets/wallpaper-molten.jpg" alt="Molten wallpaper" /></td>
  </tr>
</table>

## Under the hood

The backend is Rust and talks straight to the Windows shell: global input hooks, WASAPI for real-time system audio, COM for media session control, and WMI for hardware monitoring. The interface is React, animated with springs.

Every setting lives in one plain `settings.json` that Nook watches and applies as you save, so you can script it or keep it in your dotfiles. [SETTINGS.md](SETTINGS.md) has the full reference. **Settings › About › Reset to Defaults** resets everything.

## Install

1. Download the installer from the [latest release](https://github.com/yashinrush/Nook-AI/releases/latest).
2. Choose **Just me** or **All users**. An all-users install asks for administrator permission once.
3. Nook starts with a short splash animation, then the notch and dock appear together.

Nook updates itself: a green dot on the notch means an update is ready, and you can turn on **Auto Update** in **Settings › About**. **Launch at Login** is in **Settings › General**.

**Uninstall** from Windows Settings › Apps, or from **Settings › About** inside Nook. Both remove the app and put your native taskbar back.

If Nook is ever force-closed, it restores the Windows taskbar the next time it starts.

## Build from source

You'll need [Rust](https://rustup.rs/) and [Bun](https://bun.sh/).

```bash
git clone https://github.com/yashinrush/Nook-AI.git
cd Nook-AI
bun install
bun run tauri dev
```

To produce a release build, run `bun run tauri build`.

## Contributing

Found a bug or have an idea? [Open an issue](https://github.com/yashinrush/Nook-AI/issues) or send a pull request; [CONTRIBUTING.md](CONTRIBUTING.md) walks through setup, checks and the pull request process. Say which Windows version and monitor setup you're on if it's a display bug, since that is often what decides it.

Changing the notch or its panels? Read the [UI guidelines](docs/UI_GUIDELINES.md) and run `bun run test:ui` before opening a pull request. If the UI changed visibly, run `bun run screenshots` to refresh the images in this README.

## License

Nook is open source under the [GPLv3](LICENSE).

## Acknowledgements

Nook began as a fork of [Bloom](https://github.com/SehajveerSingh2005/bloom), also GPLv3, and still builds on much of its groundwork. Thanks to its author and contributors.
