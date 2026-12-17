# Cephalon Kronos — xhd26 fork

A free, open-source Warframe desktop companion and in-game overlay, built on
[Cephalon Kronos](https://github.com/glowseeker/cephalon-kronos) by glowseeker
(React + Rust + Tauri, MIT licence).

**This app is not affiliated with Digital Extremes. Use at your own risk.**

## Goal

Make Kronos feel as clean and easy to use as the popular closed-source
companion apps, while staying free, ad-free and open source:

- A tidy app layout: grouped left menu, a live timers panel on the right, and
  pages built around compact cards you can read at a glance.
- The same look and controls on every page (one card style, one filter style,
  one way to resize cards).
- Features players actually use day to day: Foundry with real filters, a
  Mastery helper, a sets-first Inventory, a Relic planner, and a full
  Arbitration guide.
- Inventory sync that works reliably with the current game.

Layouts take inspiration from other companion apps, but every line of UI here
is written from scratch — no code, images, icons, fonts or branding are copied
from closed-source apps.

## What's different from the original Kronos

A short overview — see [FORK_CHANGES.md](./FORK_CHANGES.md) for the full list.

| Area | Original Kronos | This fork |
|---|---|---|
| Layout | Icon sidebar, pages side by side | Top bar, grouped hover-submenu menu (Collection / Inventory / Trading / Overview / More), live timers panel; both side panels can be hidden |
| Profile | — | Mastery rank, data age ("Up to date" / "Using old data"), prime collection bar, platinum / credits / ducats / endo |
| Themes | Warframe-inspired themes | Adds curated themes (Midnight default, Tokyo Night, Catppuccin, Rosé Pine, Nord, Dracula) and 17 app-inspired palettes |
| Foundry | Slide-over panel inside Inventory | Own page: category tabs, Filters popup (11 filters), favourites, compact gold-rimmed cards with part tiles |
| Mastery | Category counts | Mastery helper: rank progress with hover XP preview, game content / star chart / intrinsics boxes, "best ways to gain mastery" |
| Inventory | Long list with inline filters | Foundry-style header and filters, gear-only "All", sets view with per-part have/need, Arcanes tab |
| Relic planner | List of owned relics with expected values | All / Owned / Missing views, refinement table with average platinum and ducats per opening for 1–4 players, reward tiles with pictures, owned counts and mastered checks |
| Arbitrations | Dashboard card, old tier list | Full section: schedule with map photos, Up next / Next S, range / time zone / clock / tier filters, favourites, desktop alerts, updated tier list |
| Inventory sync | Missed the game's short-lived login token | Finds it within seconds, keeps it for the session (memory only), syncs immediately |
| Cards | Fixed sizes | Cards size themselves to the space; − / Auto / + override |
| Settings | One long page | General / Overlays / Notifications / Themes tabs |
| Extras | — | "New item found" notice, test inventory for trying pages without syncing, auto-fit when moving between monitors |

## Using it

1. Build it (below) or run the dev build.
2. Start Warframe and log in.
3. In the app, go to **Settings → General** and turn on **Inventory sync**.
   The app catches the game's login token the next time the game talks to its
   servers (opening the Arsenal, Foundry or Market is enough) and syncs.
4. Want to look around first? Turn on **Settings → General → Test inventory**
   to fill the app with a made-up account.

### Is it safe?

Inventory sync reads Warframe's memory to find the login token the game itself
uses, then asks Warframe's own servers for your inventory. That is how most
companion apps work, but it is against Warframe's terms of service, so use it
at your own risk. The token is only kept in memory while the app runs — it is
never written to disk or to the log. Everything else (timers, arbitrations,
fissures) uses public game data and needs no sync.

## Build from source

Prerequisites (Windows):

* [Rust](https://rustup.rs/) (stable, MSVC)
* [Node.js](https://nodejs.org/) (LTS) and [pnpm](https://pnpm.io/installation)
* [LLVM](https://github.com/llvm/llvm-project/releases) — the build links with
  `lld-link` and the OCR crate needs `libclang`
* Visual Studio Build Tools (C++ workload) and WebView2
* `src-tauri/data/bin/Warframe-Exporter-CLI.exe` from
  [Puxtril/Warframe-Exporter](https://github.com/Puxtril/Warframe-Exporter/releases)
  (git-ignored; used to extract mod and arcane card images)

```bash
pnpm install          # frontend dependencies
pnpm tauri:dev        # run with hot reload
pnpm tauri build      # release build
```

Linux needs the packages listed in [wiki/Build-from-Source.md](./wiki/Build-from-Source.md).

## Project layout

```
src/                  React frontend
  components/shell/   app shell: top bar, menu, timers panel
  components/         shared UI (cards grid, notices, primitives)
  screens/            one file per page
  lib/                parsers and helpers (inventory, world state, arbitrations…)
  assets/arbi-maps/   arbitration map photos
src-tauri/            Rust backend (memory scan, log scanner, OCR, overlays)
docs/, wiki/          upstream site and wiki pages
tools/, scripts/      upstream data tools
```

More detail on how the backend works: [ARCHITECTURE.md](./ARCHITECTURE.md).

## Credits

* [glowseeker](https://github.com/glowseeker) — the original Cephalon Kronos,
  which this fork is built on.
* [browse.wf](https://browse.wf) and
  [warframe-public-export-plus](https://github.com/calamity-inc/warframe-public-export-plus)
  — arbitration schedule and game data.
* [WFCD](https://github.com/WFCD) — warframe-items data.
* Arbitration tier list and map photos: from the fork owner's own Arbitration
  Guide site (ranked by Vitus Essence per minute).

## Licence

MIT — see [LICENSE](./LICENSE). Original work © glowseeker; fork changes by xhd26.
