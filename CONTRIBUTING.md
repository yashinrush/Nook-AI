# Contributing to Nook

Thanks for helping make Nook better. This guide covers everything from setting up the project to getting your pull request merged. If anything here is unclear, open an issue and ask; that's a contribution too.

## Ways to contribute

- **Report a bug.** Use the [bug report form](https://github.com/yashinrush/Nook-AI/issues/new/choose). Include your Windows version and monitor setup (how many screens, which one is primary, display scaling), since display bugs usually depend on them.
- **Suggest a feature.** Use the feature request form, and describe the problem you're trying to solve, not only the solution.
- **Fix an issue.** Issues labelled [`good first issue`](https://github.com/yashinrush/Nook-AI/labels/good%20first%20issue) are a good start. Comment on the issue before you begin so two people don't fix the same thing.
- **Improve the docs or the website.** Typos, unclear steps and outdated screenshots are all welcome fixes.

For anything larger than a bug fix (a new panel, a new setting, a change to how the notch behaves), open an issue first to agree on the approach. It saves you from building something that can't be merged.

## Set up the project

You need Windows 10 or 11, plus:

- [Node.js](https://nodejs.org) (LTS)
- [Bun](https://bun.sh)
- [Rust](https://rustup.rs) (stable)
- Chrome or Edge, for the UI smoke test

Then, in Command Prompt:

```cmd
git clone https://github.com/<your-username>/Nook-AI.git
cd Nook-AI
bun install
bun run tauri dev
```

The first run compiles the Rust backend and takes a few minutes. After that, frontend changes reload instantly and Rust changes rebuild automatically. Stop it with **Ctrl + C**.

If an installed copy of Nook is running, quit it from the tray first, because only one copy can run at a time. If you see "Port 1420 is already in use", an earlier dev server is still running; close it and try again.

The website lives in `website/` and runs on its own:

```cmd
cd website
bun install
bun run dev
```

## How the project is organised

| Folder | What's in it |
| --- | --- |
| `src/` | The React frontend. `App.tsx` is the notch, `Dock.tsx` the dock, `Settings.tsx` and `src/settings/` the Settings window, `Overlay.tsx` the volume/brightness HUD and splash, `Calendar.tsx` the calendar window |
| `src/components/` | Notch panels (Focus, Spotlight, Clipboard, Notes, System, To-Do, Shelf, Wi-Fi, Bluetooth…) |
| `src/notchModes.ts` | The notch's views and their scroll order, defined in one place |
| `src-tauri/src/` | The Rust backend: Windows APIs, settings storage, the commands the frontend calls |
| `src-tauri/capabilities/` | Which window may use which Tauri permission |
| `website/` | The project website |
| `installer-app/` | The custom installer (`Nook-Setup.exe`) |
| `scripts/ui-smoke/` | The UI smoke test and the README screenshot generator |
| `docs/` | Screenshots, the logo and the [UI guidelines](docs/UI_GUIDELINES.md) |

Settings are stored as `nook-*` keys in `settings.json`. [SETTINGS.md](SETTINGS.md) documents every key.

## Make your change

1. **Fork** the repository on GitHub, then clone your fork (as above).
2. **Create a branch** from an up-to-date `main`. Name it after what it does, ideally with the issue number:

   ```cmd
   git checkout main
   git pull
   git checkout -b fix/issue-42-short-description
   ```

   Use `fix/…` for bug fixes, `feat/…` for features and `docs/…` for documentation.
3. **Keep the change focused.** One pull request should fix one thing. Unrelated clean-ups belong in a separate PR, so each one is easy to review.
4. **Follow the existing code.** Match the style of the file you're editing. For any change to the notch or its panels, follow the [UI guidelines](docs/UI_GUIDELINES.md). They cover colours, panel sizes, animation, scrolling and keyboard focus.

### Things to know before you start

- **New backend commands** must be registered in `generate_handler!` in `src-tauri/src/main.rs`. If only one window should use a command, check the caller's window label as existing commands do.
- **New plugin permissions** go in the right file in `src-tauri/capabilities/`. Grant them only to the windows that need them.
- **New settings** use the `nook-` prefix, are saved with the `save_setting` command, and must be documented in [SETTINGS.md](SETTINGS.md).
- **Colours** come from the theme variables (`--nook-text`, `--nook-ember`…), never hard-coded white, so light mode keeps working.
- **Never commit secrets.** API keys belong in the user's settings, not in the code, and `VITE_*` environment variables are bundled into the app where anyone can read them.

## Check your work

Run these before you open a pull request. All of them must pass:

```cmd
node_modules\.bin\tsc --noEmit
cd src-tauri
cargo test --bin nook
cd ..
bun run test:ui
```

| Command | What it checks |
| --- | --- |
| `tsc --noEmit` | TypeScript types across the app |
| `cargo test --bin nook` | Rust unit tests |
| `bun run test:ui` | The notch in a real browser: scroll order, one view per gesture, panels staying inside the notch, Command Center, and no console errors |

If you changed the website, also run `bun run build` inside `website/`.

Add tests for what you fix where you can. Rust logic that doesn't need Windows APIs can be unit-tested directly; see `clipboard.rs` and `utils.rs` for examples.

**Then try it in the real app** (`bun run tauri dev`). The automated tests can't cover everything that only happens on Windows: windows that let clicks pass through, multiple monitors, display scaling, real media, Wi-Fi and Bluetooth. Check both the dark and light themes in Settings › Appearance.

If your change is visible, run `bun run screenshots` to refresh the images in the README, and include them in your PR.

## Commit messages

Use short, imperative messages with a type prefix, like the existing history:

```
fix(clipboard): skip copies marked private by password managers
feat(focus): show a weekly summary on Sundays
docs: explain how to run the UI smoke test
```

Common types are `feat`, `fix`, `docs`, `refactor`, `test` and `chore`. The part in brackets (the area you changed) is optional.

## Open a pull request

1. Push your branch to your fork and open a pull request against `main`.
2. **Title:** a summary like your commit message, e.g. `fix(clipboard): skip copies marked private`.
3. **Description:**
   - Start with `Fixes #123` if it closes an issue. GitHub then closes the issue automatically when the PR is merged.
   - Explain what you changed and why.
   - Say how you tested it, including which checks you ran.
   - Add screenshots or a short recording for anything visible.
4. Keep the PR up to date with `main` if it falls behind.

### What happens next

A maintainer reviews your pull request, usually within a few days. They may:

- **Approve and merge** it, or
- **Request changes**, with comments on the lines to change. Push new commits to the same branch; the PR updates by itself, so there's no need to open a new one.

Every review is about the code, never the person. If you disagree with a comment, reply and explain; discussion is welcome.

## Reporting security issues

**Please don't open a public issue for a security problem.** Use **Report a vulnerability** on the repository's [Security tab](https://github.com/yashinrush/Nook-AI/security) so it can be fixed before it's disclosed. If that option isn't available, open an issue that only asks for a private contact, without any details.

## License

Nook is licensed under the [GNU GPL v3](LICENSE). By contributing, you agree that your contributions are licensed under the same terms.

Nook builds on [Bloom](https://github.com/SehajveerSingh2005/bloom), also GPLv3. Keep existing copyright and license notices intact.
