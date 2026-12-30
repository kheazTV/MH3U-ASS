# MH3U-ASS PWA — Bauplan

Modern rebuild of **Athena's Armor Set Search (MH3U / MH3G)** as an offline-first
PWA. Runs 100% client-side — no server, no backend — on **Android, Windows and
Linux (incl. ARM)**, installable as an app and distributable as a portable
single-file HTML.

> Original Windows app (C++/CLI) by AthenaADP — MIT licensed — lives untouched
> in [`legacy/`](../legacy). This project reuses its game data files only.

## Architecture

| Layer | Choice | Why |
|---|---|---|
| Build | **Vite 5** | fast, static output, ecosystem plugins |
| UI | **Preact + TypeScript** | 3 KB runtime, JSX, no re-render overkill for a form+list app |
| PWA | **vite-plugin-pwa** (Workbox) | precaches the whole bundle → full offline after first load |
| Portable | **vite-plugin-singlefile** | one self-contained `MH3U-ASS-Portable.html` (double-click, `file://`) |
| Data | game data converted to JSON at **build/dev time** (committed) | runtime stays dumb+fast; no txt parsing in browser |
| State | localStorage | charms saved locally; settings persist |

**Data flow:** `legacy/Athena's ASS MH3G/Data/*.txt` (JP base + positional
language files) → `scripts/convert-data.mjs` → `src/data/{en,de}.json`
(bundled, ~500 KB raw / ~80 KB gzipped, both locales shipped).

**Original file formats** (reverse-engineered from the C++ loaders):

- `skills.txt`: `pingId,abilityId,skillName,abilityName,points,type[,tags…]` —
  empty `points` marks the **Torso Up** ability. Language file = ability names
  (first-appearance order) then skill names (file order).
- `<piece>.txt`: `name,gender,type,rarity,slots,hr,elder,def,maxDef,5×res,
  5×(ability,points),4×(mat,count),pingId[,jEvent]`. Skill columns reference
  **ability (tree) names**. Language file = names positionally.
- `decorations.txt`: `name,rarity,slots,hr,elder,2×(ability,points),A×4,B×4,pingId`
- `components.txt`: `pingId,name[,Event|jEvent|difficulty]` (1:1 language lines)
- `tags.txt`: 6 tags, +3 implicit (`All`, `Misc`, `Related`) prepended by the loader.

## Search algorithm (faithful to Athena's ASS)

1. **Filter** per piece slot: hunter type, gender, progress caps (HR/elder stars),
   piercings/event/Japanese-DLC toggles.
2. **Dominance pruning** per slot (same rule as the original `Armor::IsBetterThan`):
   drop pieces strictly worse than another piece on {required skill points,
   slots, defense}. Torso-Up pieces are always kept.
3. **Combination search** over the 5 pruned slot lists with suffix-max bounds
   pruning; torso piece with Torso Up duplicates its skill points onto the
   other four pieces.
4. **Decoration filling**: remaining skill deficits filled greedily by
   points-per-slot using the piece slots + charm slots (2-ability jewels only
   used when their second ability isn't a negative on a required tree).
5. Results capped (default 50), sorted by defense; each set shows piece list,
   jewels, charm, and per-skill points vs. threshold.

**Charms** are user-entered (they're randomized per player in MH3U): up to 2
abilities + 0–3 slots, stored in localStorage, selectable per search.

## Distribution (GitHub Actions, `.github/workflows/deploy.yml`)

Every push to `master`:
1. `npm run build` → static PWA → **GitHub Pages** (install as app: Android/
   Windows/Linux — offline capable, icon, standalone window).
2. `npm run build:portable` → single-file HTML → attached to the rolling
   **"Portable (latest)" GitHub Release** (1-click download, double-click to run).

Version tags (`v*`) additionally produce a fixed release.

## Scope

- ✅ In: skill search, mixed sets, charms, decorations, DE/EN/JA/FR/ZH data
  (UI starts DE/EN), PWA + portable, offline.
- ✅ In: decoration availability filter (progress sliders) + manual jewel
  blacklist; armor inventory — mark pieces as owned/excluded, "only use
  crafted pieces" mode, auto-exclude pieces needing Pallium/Mantle/Gem drops.
- ⛔ Out (for now): charm import from game dumps, new-game data updates beyond
  the shipped Athena data (re-run `npm run convert` when upstream data changes).
