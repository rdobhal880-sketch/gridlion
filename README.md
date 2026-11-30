# GRIDLION 🏁

**The F1 rarity game.** Two daily Grands Prix (**Normal** for every fan, **Niche** for the anoraks), seven prompts each, the same for everyone. Keep guessing until you name a valid answer: the rarer it is, the faster you go.
"Name a driver who raced for Ferrari": Lewis Hamilton barely moves the needle; Nicola Larini sends you flying.

Unofficial fan game, not affiliated with Formula 1, the FIA or any team. F1 data: [f1db](https://github.com/f1db/f1db) (CC BY 4.0).

---

## Status

| Stage | What | State |
|---|---|---|
| 1 | Data pipeline · familiarity scoring · matcher · prompt engine · tests | ✅ done |
| 2 | Daily Grand Prix (single player), animations, sound, sharing, archive | ✅ done |
| 2.5 | Normal + Niche modes, 9 tiers, cars as answers, keep-guessing ("That's incorrect"), Krillion-style in-place reveal | ✅ done |
| 3 | Unlimited mode UI (generator + never-repeat engine already built and tested) | next |
| 4 | Accounts (Supabase + Google), synced stats, themed packs, server-checked leaderboards | |
| 5 | Multiplayer: Engine Blow Party → Head-to-Head Qualifying → Friends League | |
| 6 | Polish: performance, accessibility, sound, edge cases | |

## Quick start

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # 309 unit tests (matcher, schedule, scoring, templates, cars, modes, data)
npm run build          # static export → out/
npx playwright install chromium && npm run e2e   # plays a full Daily GP in a browser (desktop + mobile)
```

Node 20+ (22 recommended). The generated data in `data/generated/` is committed, so the game runs without fetching anything.

## Refreshing F1 data

```bash
npm run update-data    # = fetch-f1db → build-data → build-daily → validate-data
```

- **Source:** [f1db](https://github.com/f1db/f1db), an open database of every World Championship race since 1950, updated after each race weekend. The brief suggested Jolpica (the Ergast successor); f1db carries the same results plus richer metadata (team lineage, circuit names, nationalities) as plain files, with no API rate limits (Jolpica allows 4 requests/second plus an hourly cap).
- **Weekly job:** `.github/workflows/update-data.yml` runs every Monday, rebuilds the data, runs the tests and commits any changes.
- **Validation:** `npm run validate-data` fails on duplicates, impossible dates, broken references, missing fields or a missing champion. Entities with no aliases are listed as warnings.

### Wikipedia pageviews (optional, recommended)

The brief weights familiarity 35% on Wikipedia pageviews. `npm run fetch-pageviews` fetches them (≈1,200 requests, a few minutes) into `data/manual/pageviews.json`, after which `build-data` uses them automatically. Until then the hand-rated **fame** score stands in for pageviews. Pin awkward article titles in `data/manual/wikipedia-titles.json`.

## Where to tune things

| File | What |
|---|---|
| `src/lib/game/tiers.config.ts` | Tier thresholds, km/h ranges, Purple Lap bonus, timer, Red Flag rule |
| `src/lib/game/familiarity.config.ts` | Familiarity blend weights |
| `data/manual/fame.json` | Hand-rated name recognition (drivers, teams, circuits, engines, **cars**), plus **cult** answers (these trigger *Undercut Failed*) |
| `data/manual/aliases.json` | Nicknames and extra names (Checo, Iceman, COTA…) |
| `data/manual/denylist.json` | Fuzzy matches the matcher must never make |
| `data/manual/display-names.json` | Clearer circuit names for prompts |
| `data/manual/daily-overrides.json` | *(create it)* `{ "exclude": [promptKey], "gems": { promptKey: { "gem": id, "fact": "…" } } }` |
| `src/lib/daily/schedule.ts` | `LAUNCH_DATE_UTC` (GP #1 = 1 Nov 2026). Changing it reshuffles every day, so set it once before launch. |

After editing any `data/manual` file: `npm run build-data && npm run build-daily`.

## How it works

**Matcher** (`src/lib/matcher/`), a pure function, run in this order:
normalise (accents, punctuation, filler words) → exact name/alias → initial + surname ("M. Schumacher") → word-order-free match → Damerau–Levenshtein fuzzy (edit budget scales with length) → Double Metaphone sound-alikes.

- It resolves against **every** entity of the kind, then checks the prompt's constraints. A real-but-wrong answer is never "corrected" into a valid one: it's "That's incorrect" and you keep guessing.
- A shared surname ("Schumacher") is auto-picked when only one person fits the prompt; otherwise a *Which one?* picker appears, and the clock pauses while it's open.
- When two different names are about equally close, it asks instead of guessing.
- When a typo sounds like a much more famous name ("lekler" → Leclerc over Michel Leclère), it picks the famous one, unless only the obscure one fits the prompt; then it asks.

**Familiarity** (`scripts/lib/familiarity.ts`): a 0–100 blend of prominence (log starts, wins, titles, podiums, poles), recency, hand-rated fame, Wikipedia pageviews (when fetched) and live player data (zero weight until a backend exists).

**Rarity**: always relative to the prompt. It blends rank-in-pool with an estimated pick-share (softmax of familiarity); the most obvious answer is always 0th percentile. Observed answer counts replace the estimates once 200+ answers exist.

**Prompts** (`src/lib/game/prompts/templates.ts`): 90 templates × slots = **10,465** distinct prompts, each with 8–2,000 valid answers computed from the data. Answers can be drivers, teams, circuits, engine makers, Grands Prix or **cars** (784 models; lettered variants such as Lotus 72B/C/D/E are merged into one model). Nothing is hand-written.

**Daily pools** (`scripts/build-daily-pool.ts`): two curated pools. **Normal** (~430 prompts) has famous subjects, the 1970s onwards, plenty of obvious answers and well-known gems. **Niche** (448 prompts) has recognisable questions with deep-cut answers: older eras, stacked constraints and single races, and it never repeats a Normal prompt. Each prompt has a **Purple Lap** gem chosen for rarity × fun that is still gettable, plus a fact computed from the data.

**Daily schedule** (`src/lib/daily/schedule.ts`): deterministic. Seeds are `cyrb128` hashes feeding `sfc32`; `Math.random()` is never used for content. Each ~57-day epoch shuffles the buckets once and deals 7 prompts a day with 7 distinct categories and no repeats. It changes at 00:00 UTC, and the archive uses the same function with past dates.

**Unlimited** (`src/lib/unlimited/generator.ts`): templates × slots with a persisted set of seen-prompt hashes. Tested for 500 prompts in a row with zero repeats. It ramps from broad templates (prompts 1–5) to stacked ones (15+).

## Decisions made without asking (change any of them)

- **Timer**: 25 s per daily prompt (as Krillion does). Time in the picker doesn't count, and a reload doesn't reset the clock.
- **Keep guessing**: any wrong answer (a real name that doesn't fit, or a name we don't know) shows "That's incorrect" and you keep trying until the 25 seconds run out. Your first correct answer scores, and wrong guesses are counted but cost nothing. Running out of time scores 0.
- **Nine tiers**: Grandstand, Fan Zone, Midfield, Points Finish, Podium, Front Row, Pole Position, Parc Fermé, Backmarker Legend (+ the Purple Lap).
- **Red Flag** rule on: reusing an answer you already scored today asks you for a different one.
- **Purple Lap** = 250 + 50 bonus = 300 km/h.
- **Single-player is client-side** for now (works offline, no account needed). Server-checked answers for ranked leaderboards arrive with accounts in stage 4.
- **Planned for multiplayer: PartyKit (Cloudflare)**. The Engine Blow Party fuse has to run on the server, so each room needs a process that stays alive. Vercel functions can't hold WebSockets, and Supabase Realtime relays messages but can't run a timer.
- **Animation**: Motion (Framer Motion) for the interface, since it's declarative and has spring physics. Confetti and smoke use a pooled `<canvas>` particle system instead of PixiJS, which keeps the bundle small. Only `transform` and `opacity` are animated, and there's a reduced-motion mode.
- **Fonts** (Titillium Web, Barlow Condensed, JetBrains Mono) are self-hosted via @fontsource: no third-party requests, and they work offline.
- **Indianapolis 500** rounds (1950–60) count, because they're official World Championship races. Indy-only drivers get low familiarity and are never chosen as gems.

## Project layout

```
data/generated/      built JSON (committed): drivers, constructors, circuits, engines, GPs, races, daily pool
data/manual/         hand-curated inputs (aliases, fame, denylist, display names)
scripts/             build-data, build-daily-pool, validate-data, fetch-f1db, fetch-pageviews, serve-static
src/lib/data/        types, F1DB class, loaders, validation
src/lib/matcher/     normalise, distances, phonetics, resolve
src/lib/game/        tiers.config, familiarity.config, scoring, evaluate, facts, prompt templates
src/lib/daily/       deterministic schedule
src/lib/unlimited/   procedural generator
src/lib/client/      storage, settings, audio synth, progress & stats, sharing
src/components/      App shell, Menu, DailyGame, StartLights, PromptCard, TierReveal, Speedometer, …
tests/               Vitest      ·      e2e/   Playwright
```

## Deploy

**Vercel**: import the repo; the framework preset is Next.js and the output is static (`output: 'export'`). No environment variables are needed yet.
**Any static host**: `npm run build` and upload `out/`. Use `npm run build:static` for relative asset paths (hosting under a sub-path), or `npm run pack:artifact` for hosts that reserve `_`-prefixed names (renames `_next/` → `assets/` into `dist-artifact/`).
**Supabase** (stage 4): see `.env.example`.

## Credits

F1 data © the f1db contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Game concept inspired by [Krillion](https://krillion.io). No official logos, liveries or driver photos are used; the car is drawn in SVG.
