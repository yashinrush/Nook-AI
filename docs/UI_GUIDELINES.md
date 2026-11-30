# Nook UI guidelines

How the notch looks and behaves, and what to check before changing it. Read this before adding a panel, a button, or an animation.

## Principles

1. **The notch never steals from the user.** It doesn't take keyboard focus, the foreground window, or the cursor unless the user asked for it.
2. **One gesture, one result.** One wheel notch or one trackpad swipe moves exactly one view. Scrolling over a list scrolls the list.
3. **Calm motion.** Everything springs from the top edge, where the notch grows from. Nothing pops, overlaps, or draws outside the notch.
4. **Fewer, better controls.** Every button earns its place. Duplicate entry points and settings shortcuts are removed, not added.
5. **Private by default.** Anything personal (clipboard, notes, keys) stays local and out of diagnostics.

## Brand tokens (Ember)

Set in `src/theme.ts` for every theme mode. Always use the variable, never a hex value.

| Token | Use |
| --- | --- |
| `--nook-ember` | Accent: active states, primary actions, focus rings, progress |
| `--nook-glow` | Secondary accent: gradients, second data series |
| `--nook-on-ember` | Text on an ember fill |
| `--nook-text`, `--nook-text-muted` | Primary and secondary text |
| `--nook-group-bg`, `--nook-border` | Surfaces and hairlines inside panels |

Light mode uses a deeper ember automatically, so don't special-case it.

## The carousel

The order is defined once, in `CAROUSEL_ORDER` in `src/notchModes.ts`. From **Status** (home) scrolling goes **Focus → Spotlight → To-Do → Notes → Clipboard → Shelf → System → Calendar → Command Center**, then wraps. Music appears just before Status only while media is available, so the views after home keep fixed positions.

To change the order, edit that list. The UI smoke test reads the same list.

## Anatomy of a panel

- Mount it inside `<AnimatePresence>` with `{...PANEL_MOTION}`. Don't write a custom enter/exit.
- Give the wrapper the `nk-drawer-expanded` class (or an equivalent). It is positioned 36px below the clock row with `height: calc(100% - 36px)`. **Never set an inline `height: 100%` on it**, because that pushes the bottom 36px outside the notch.
- Build the content from `src/components/panelKit.tsx`: `PanelHeader` for the back button, title and actions, and `NookPanels.css` classes (`nk-btn`, `nk-chip`, `nk-icon-btn`, `nk-scroll`, …).
- Add the mode to `PANEL_MODES` (in `src/notchModes.ts`) if it should stay open when the pointer leaves.
- Add a height in `getDynamicHeight` and a width in `getDynamicWidth` in `App.tsx`. Standard panel width is **480px**. The height is the content's height plus 36px for the clock row, with at least 12px of bottom padding.

| View | Width × height |
| --- | --- |
| To-Do, Notes, Clipboard | 480 × 310 |
| Spotlight | 520 × 340 |
| Wi-Fi, Bluetooth | 480 × 340 |
| Command Center | 480 × 230 |
| System | 480 × 262 |
| Focus | 480 × 256 |
| Shelf | 480 × 255 |

## Motion

- Panels: fade, rise 6px, scale from 0.985 and un-blur, starting 50ms after the notch begins resizing. The exit is a quick 120ms fade.
- Notch size: springs (`stiffness ≈ 400–450`, `damping ≈ 29–31`). Keep new springs in that range so everything feels like one object.
- Respect `prefers-reduced-motion` for anything decorative.

## Scrolling and hover

- Wheel handling lives in `handleWheel` (`App.tsx`). Scrollable areas are detected automatically (`overflow: auto`), so new lists need no special-casing. Only add to the "consumes the wheel" list for non-scrolling widgets that use the wheel themselves.
- A panel switch locks the wheel until the gesture ends, which absorbs trackpad inertia. Mouse wheels can step again after 380ms.
- When a switch makes the notch smaller, a "pointer left" isn't trusted until the pointer actually moves. Don't remove this; it stops the notch from snapping shut mid-scroll.

## Keyboard and focus

The notch window is non-activating, so text inputs only receive keys after asking for focus. Use `useNotchKeyboard()` from `panelKit.tsx`: call `grab` on focus or mouse-down, and focus is released automatically when the panel unmounts. Every Escape handler inside a panel must call `stopPropagation()`, or the notch's own Escape closes the whole panel.

## Command Center buttons

Every button needs a `title` tooltip. The row fits 12 buttons at 480px. Before adding one, remove one, or move the action into the carousel or Settings instead. Removed on purpose, so don't reintroduce: the notification-center bell and the Battery Saver shortcut.

## Before you merge a UI change

1. `bun run test:ui` passes. It checks carousel order, one step per gesture, list scrolling, panels staying inside the notch, Command Center fit and tooltips, the removed buttons and bell icons, the focus ring, and console errors. Screenshots of every view are written to `scripts/ui-smoke/out/`; look at them.
2. Check it in the real app (`bun run tauri dev`) for the things the smoke test can't simulate: clicks passing through the transparent window, real media, Wi-Fi and Bluetooth data, multiple monitors, and display scaling.
3. Check both Dark and Light themes in Settings › Appearance.
4. If you added a setting, document its key in `SETTINGS.md`.
