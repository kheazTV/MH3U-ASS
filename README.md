# MH3U-ASS — Armor Set Search for Monster Hunter 3 Ultimate

An offline-first, installable web app (PWA) that rebuilds **Athena's Armor Set
Search (ASS)** for Monster Hunter 3 Ultimate — running entirely in your browser
with **no server and no internet connection** once loaded.

> **This is a fork of [AthenaADP/MH3U-ASS](https://github.com/AthenaADP/MH3U-ASS)**
> (Athena's ASS), the classic Windows desktop tool written in C++/CLI. All credit
> for the original program and its carefully compiled game data goes to
> [AthenaADP](https://github.com/AthenaADP) and contributors. The original
> application is preserved untouched in [`legacy/`](legacy); this fork rebuilds
> the experience as a modern web app on top of its MIT license.

## Try it

| Variant | Link |
|---|---|
| **PWA (install as app)** | **[kheaztv.github.io/MH3U-ASS](https://kheaztv.github.io/MH3U-ASS/)** — open once, then "Install app" / "Add to Home Screen". Works fully offline afterwards. |
| **Portable single file** | [Releases → "Portable (latest)"](https://github.com/kheazTV/MH3U-ASS/releases/tag/portable) — download `MH3U-ASS-Portable.html` and double-click it anywhere. No installation, no server, works from a USB stick. |

## Features

- 🔍 **Mixed set search** across all 5 armor slots with automatic decoration filling
- 🎯 All **123 skill trees / 237 skills** from MH3U (incl. MH3G data)
- 🔮 **Talisman (charm) support** — add your own charms, stored locally on your device
- 🧍 Filters for hunter type (Blademaster/Gunner), gender, HR / village star progress,
  piercings, event armor, Japanese DLC, weapon slots
- 📈 **Torso Up** mechanic implemented exactly like the original
- 🌍 Game data available in **German and English** (more languages shipped by the
  original data can be added)
- 📴 **100% offline** — the whole app is a static bundle; your charms and settings
  never leave your device

## How it's built

- **Vite + Preact + TypeScript**, PWA service worker (offline caching), packaged as a
  single portable HTML file via `vite-plugin-singlefile`
- Game data is converted from Athena's original text files into JSON at development
  time (`scripts/convert-data.mjs`) — the app itself just loads plain JSON
- Every push to `master` automatically rebuilds both variants via **GitHub Actions**:
  the PWA is deployed to GitHub Pages and the portable file is attached to a rolling
  **"Portable (latest)"** release

### 🎸 Vibe-coded

This rebuild was **vibe coded** — developed end-to-end by pair programming with an
AI coding agent: **Hermes Agent** running on the **GLM 5.3 Flash** model
(Z.ai). Human provided the vision, prompts and play-testing; the agent wrote the
code, the converter and the CI pipeline.

## Development

```bash
npm install          # install dependencies
npm run dev          # local dev server
npm run build        # PWA build → dist/
npm run build:portable  # single-file build → dist-portable/index.html
npm run convert      # regenerate src/data/*.json from legacy game data
```

Requires Node 18+.

## License

MIT — inherited from the original Athena's ASS. See [LICENSE](LICENSE).
