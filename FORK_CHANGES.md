# Fork changes

Everything this fork changes compared with upstream
[Cephalon Kronos v0.8.0](https://github.com/glowseeker/cephalon-kronos) (`989f0fd`),
grouped by area. Newest work is at the bottom of each section.

## App shell and navigation

- **Top bar** (`components/shell/TopBar.jsx`): menu show/hide button, "Fit to this
  screen" button, app name, inventory-sync and log-scanner status lights, update
  notice, timers-panel toggle.
- **Left menu** (`components/shell/NavRail.jsx`, `navConfig.js`):
  - Sections: Collection (Foundry, Mastery helper), Inventory (Inventory, Relic
    planner, Resources ›), Trading (Rivens ›, Trading analytics), Overview
    (Arbitrations ›, Stats), and a More › menu holding the older pages
    (Dashboard, History, Collectibles, Checklist, Mods, Notes, Maps,
    Adversaries, Wiki, About).
  - Items with › open a submenu on hover; clicking goes to the first entry.
  - Profile card: Mastery rank, "Up to date" / "Using old data" with last
    update time, prime collection bar, platinum / credits / ducats / endo.
  - Can be collapsed to an icon strip or hidden completely.
- **Timers panel** (`components/shell/WorldPanel.jsx`): Baro, current
  Arbitration (new tier list), daily reset, world cycles as cards; Fissures tab
  with normal / Steel Path / Void Storm filter. Has its own close button.
- App opens on Foundry. Placeholder pages (`screens/ComingSoon.jsx`) for
  Crafting helper, Archon shards, Trading analytics and Stats.
- **Monitor fit** (`lib/windowFit.js`): after the window is dragged to another
  monitor it resizes to the same share of the new screen; the backend
  re-caches the window's monitor (`refresh_main_monitor` command) so pop-ups
  follow it.

## Look and feel

- Colour tokens per theme (shell, surface, surface-hover, border) and a fix so
  Tailwind opacity modifiers work with theme colours (`tailwind.config.js`).
- New curated themes: Midnight (default), Tokyo Night, Catppuccin, Rosé Pine,
  Nord, Dracula. Midnight was later brightened for readability.
- **App themes**: 17 palettes inspired by popular apps (Claude, ChatGPT,
  Gemini, Netflix, Amazon, YouTube, Spotify, Twitch, Steam, WhatsApp,
  Snapchat, Instagram, TikTok, Discord, X, Telegram, Reddit). Colours only.
- Sentence-case titles and tabs instead of all-caps.
- Gold card rim (`.card-rim`), tinted toward each theme's accent.
- Older "More" pages get a lighter background and brighter text
  (`.legacy-page`).
- Dashboard cards get a − / % / + size control, remembered per card.

## Foundry (`screens/Foundry.jsx`)

- Own page instead of a slide-over inside Inventory. Blueprints view first,
  Building view second (live countdowns).
- Category tabs: All, Warframe, Primary, Secondary, Melee, Modular, Arch,
  Companion.
- Filters popup with Any / Yes / No: type (Prime / Normal), mastery, ready to
  build, favourite, fed to Helminth, owned, Prime Resurgence, contains Argon
  Crystals, vaulted, used for crafting, Incarnon.
- Compact gold-rimmed cards: picture, part tiles with counts, "BP" mark when
  only the part's blueprint is owned, drop sources on hover, gold mastery
  badge, vaulted / ready / owned / MR in the footer. Favourite stars saved
  locally. All items shown, sorted A–Z.
- Blueprint data gains category, prime, vaulted, used-for-crafting, subsumed,
  Incarnon, Argon and MR fields (`lib/inventoryParser.js`).
- Varzia's Prime Resurgence stock is parsed from the world state
  (`lib/worldstateParser.js`).

## Mastery helper (`screens/Mastery.jsx`)

- Rank progress card with a striped preview of the XP the hovered item would
  add.
- Game content / Star chart / Intrinsics boxes; each row opens the full list.
- "Best ways to gain mastery": Easy (owned, not mastered), From relics
  (unvaulted primes), Not owned yet — biggest XP first.

## Inventory (`screens/Inventory.jsx`)

- Foundry-style header: search, sort, card size, Filters popup; tabs All,
  Sets, Warframes, Weapons, Companions, Companion Weapons, Archweapons,
  Vehicles, Amps, Arcanes, Misc, Ayatan.
- "All" shows gear only (no resources, prime parts, arcanes, mods, Ayatan).
- Sets view: set picture with complete-sets count, parts owned, value, and a
  row of part tiles with have/need.
- Item cards match Foundry and Mastery (rank bar, forma badge, sources).

## Relic planner (`screens/Relics.jsx`)

- Views: All relics, Owned, Missing (relics you don't own — new
  `missingRelics` list in the inventory data).
- Players picker (1–4) for the averages, era and vault filters, sort by
  name / platinum / ducats, card size control, void traces.
- Gold-rimmed relic cards: picture with owned count, vaulted badge, a
  refinement table (owned, average platinum and ducats per opening), and the
  six rewards as tiles with picture, owned count, a check when the item is
  already mastered, and a rarity colour bar.
- Relic rewards carry a picture (the part or item the blueprint builds).

## Shared card grid (`components/FitGrid.jsx`)

- Cards are drawn at a base width and scaled to fill their column, so closing
  a side panel makes cards bigger instead of stretching them.
- − / Auto / + control per page (Foundry, Mastery helper, Inventory,
  Relic planner).

## Arbitrations (`screens/Arbitrations.jsx`, `lib/arbiData.js`, `lib/arbiSchedule.js`)

Ported from the fork owner's Arbitration Guide site:

- Tier list ranked by Vitus Essence per minute: S / A / B / C / D, SP
  (special), Survival / Disruption ranked by tileset, unranked. Saryn-viable
  and Dark Sector resource-bonus tags. Replaces the old tier list everywhere.
- Schedule: current arbitration card with map photo, ‹ › arrows, a still
  "Up next" list of 5 plus "Next S", back-to-current button; range (24 h – 12
  months), local / UTC, 12 h / 24 h / military clock, tier filter; day-by-day
  list. Map photos live in `src/assets/arbi-maps/<node>.jpg`.
- Favourites: star nodes, see when each comes up next; all nodes by tier.
- Alerts: desktop notification a chosen time before matching arbitrations
  (favourites and/or tiers).

## Inventory sync (`src-tauri/src/memory_scan.rs`, `main.rs`)

- The game keeps its API address (with the login token) in memory only for a
  few seconds per server request; the old scan was too slow and too rare to
  catch it.
- Memory search now uses `memchr` (optimised even in dev builds): ~5 s
  instead of ~50 s per pass.
- The token is kept in memory (never on disk or in logs) for the session and
  reused; a short watcher catches it when it is missing and the UI syncs
  straight away (`inventory-auth-found` event).
- Pages keep showing existing data while a sync runs.

## Other additions

- **Settings tabs**: General, Overlays, Notifications, Themes.
- **Test inventory** (`lib/testInventory.js`): a generated account built from
  real game data, switched on in Settings → General, for trying pages without
  syncing. Real syncs don't overwrite it while it is on.
- **New item found** (`components/NewItemsNotice.jsx`): bottom-left notice
  after a sync finds newly owned items, with a review list.
- `components/ItemDetailPanel.jsx`: stand-in for a component upstream imports
  but never committed (production builds failed without it).
