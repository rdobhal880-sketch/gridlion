# GRIDLION 🏁

**The F1 rarity game.** Two daily Grands Prix (**Normal** for every fan, **Niche** for the anoraks), seven questions each, the same for everyone. Keep guessing until you name a correct answer: the rarer it is, the further your car goes down the road, in your team's colours, with your favourite driver reacting in the cockpit.
"Name a driver who raced for Ferrari": Lewis Hamilton is a Tyre Blowout; Nicola Larini gets you into Q3.

Unofficial fan game, not affiliated with Formula 1, the FIA or any team. F1 data: [f1db](https://github.com/f1db/f1db) (CC BY 4.0).

---

## Status

| Stage | What | State |
|---|---|---|
| 1 | Data pipeline · familiarity scoring · matcher · prompt engine · tests | ✅ done |
| 2 | Daily Grand Prix (single player), animations, sound, sharing, archive | ✅ done |
| 2.5 | Normal + Niche modes, cars as answers, keep-guessing ("That's incorrect"), Krillion-style in-place reveal | ✅ done |
| 2.6 | Answers checked on the server · five stages · race scene with your team's car · one-time garage (team + driver from the current grid) · driver cam · redesign · easier Normal pool from 1 Dec 2026 (archive frozen) | ✅ done |
| 3 | Unlimited (endless questions behind a pass) · head-to-head rooms, private and public with quick race · themed packs · friends leagues · stats and trophies · save file · link preview, home-screen icon, privacy page | ✅ done |
| Next | Card payments for Unlimited (needs a payment account and a price) · accounts · server-side timer · rate limits shared between servers | |

Rooms and leagues need the shared database: connect **Upstash for Redis** to the Vercel project. `GET /api/online` says whether it's connected; until it is, those pages say they aren't open yet. If a custom domain is added, set `NEXT_PUBLIC_SITE_URL` so link previews and the sitemap use it.

## Quick start

```bash
npm install
npm run dev            # http://localhost:3000
npm test               # 320 unit tests (matcher, schedule, archive freeze, stages, server API, templates, cars, data)
npm run audit-answers  # every valid answer of every daily question, plus its aliases, must be accepted
npm run build && npm run e2e   # plays a full Daily GP in a browser against `next start` (desktop + mobile)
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
| `src/lib/game/tiers.config.ts` | The five stages: thresholds, points, metres, colours, result-card lines, team radio; timer per mode; Red Flag rule |
| `src/lib/teams.ts` | Team colour schemes for the cars (unknown future teams get a generated scheme) |
| `src/lib/scene/engine.ts` | The race scene: speeds and length of each stage's run, effects |
| `src/lib/scene/looks.ts` | What each circuit looks like, and which era it belongs to |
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

**Daily pools** (`scripts/build-daily-pool.ts`): versioned. **v1** (`daily-pool-*-v1.json`) is frozen and serves the archive, 1–30 Nov 2026, exactly as it was played (`tests/fixtures/archive-v1.json` guards it). **v2** serves every day from 1 Dec 2026: **Normal** (356 questions) is easier, with famous subjects, the late 1970s onwards, lots of common answers and well-known gems; **Niche** (448) is harder, with older eras, stacked constraints and single races, and never repeats a Normal question. Each question has a hidden **Grand Slam** gem chosen for rarity × fun that is still gettable.

**Daily schedule** (`src/lib/daily/schedule.ts`): deterministic. Seeds are `cyrb128` hashes feeding `sfc32`; `Math.random()` is never used for content. Each epoch shuffles the buckets once and deals 7 questions a day with 7 distinct categories and no repeats. It changes at 00:00 UTC; `puzzleForDay` picks the pool version by date.

**Security** (`src/server/game.ts`, `src/app/api/*`): the F1 database, the pools, the gems and the matcher run only on the server. The browser gets question text (`GET /api/puzzle`) and a verdict for each guess (`POST /api/answer`: stage, points, metres, the name it matched), never the answer list or a rarity figure. The server clock decides what "today" is, so future days can't be fetched. Requests are validated and rate-limited per IP (in memory; swap in Redis/Upstash for a hard limit across instances). There is no multiple choice: a shared surname ("Schumacher") asks you to type the full name, without listing anyone. The name preview (`GET /api/recognise`) only says which name it recognises. The per-question timer still runs in the browser.

**Race scene** (`src/lib/scene/`): one canvas behind every screen, a side-on tracking shot at a twilight circuit with parallax layers (skyline, floodlights, grandstand, catch fence and boards, track, kerbs), pre-rendered tiles with real motion-blurred copies, camera shake and zoom, sparks, smoke, debris, confetti and fireworks. Each stage has its own run: a blowout (tyre bursts, smoke, limp), Q2 and Q3 runs, the win (finish line, flag, fireworks, arm out of the cockpit), and the Grand Slam (DRS open, purple light trail, the lot). Reduced motion shows a still scene. The cars are drawn from simple shapes in plain team colours, with no real liveries or logos.

**Results** (`POST /api/finish`): a race-report screen with your score, today's score curve with your position ("better than X% of today's players"), a race log of your seven answers drawn as distances, and the stage table. Each correct answer carries a server signature, so a finished race can be counted without trusting the browser's maths. Connect a Redis store to count real players (Vercel → Storage → Upstash for Redis; it sets `KV_REST_API_URL` / `KV_REST_API_TOKEN`, or use `UPSTASH_REDIS_REST_URL` / `_TOKEN`). Every finished live race is then recorded once per browser, and the real curve replaces the estimate after 25 players. Until then the curve is a labelled estimate, simulated from how players are expected to answer today's questions.

**Background circuits** (`src/lib/scene/looks.ts`, `scripts/build-tracks.ts`): every circuit F1 has raced on (78, from f1db), chosen from a small chip in the header. By default the game follows the calendar and shows the next race. Each circuit has a look: time of day, horizon (mountains, hills, forest, city, desert, dunes), water and boats, generic landmarks (a Ferris wheel at Suzuka and Singapore, Mt Fuji, the banking at Monza, a castle at the Nürburgring…), street buildings or grandstands, barriers (TecPro, walls, Armco, hay bales), kerbs and weather (rain at Spa). Circuits from the history books bring their era: a 1950s front-engined car, a 1960s cigar, a 1970s wedge with an airbox, a flat 1980s turbo car or a 1990s high-nose car, a period kit and helmet for the driver, and an old-film grade. Real track outlines come from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT, `data/external/f1-circuits`).

**Red flag** (timeout): a puncture, a full spin, the driver is thrown out, lands, and sits on the track seeing stars while a marshal waves the red flag.

**Garage** (`GET /api/grid`): the current grid is everyone who started the most recent race in the data, with the team they drove for there, so it follows driver changes and new seasons on its own. Players choose once, before their first race (changeable in Settings). The driver cam shows the driver from the chest up, in their team's race suit and helmet colours. They act out each answer: hands on the wheel while thinking, head in hands, a shrug, a thumbs-up, fists in the air, the trophy. It is stylised, with no likenesses, and the race engineer's radio does the talking.

**Unlimited** (`src/lib/unlimited/generator.ts`): templates × slots with a persisted set of seen-prompt hashes. Tested for 500 prompts in a row with zero repeats. It ramps from broad templates (prompts 1–5) to stacked ones (15+).

**Themed packs** (`src/lib/packs.ts`): each pack is a filter over the Unlimited catalogues; the server picks ten questions with a fixed rank, so a pack stays the same between data refreshes. Add an entry to add a pack.

**Public rooms** (`src/server/rooms.ts`): listed while somebody is in the lobby. Two drivers start a 30-second countdown, and drivers whose phone went quiet are left out. Strangers never see typed text (everyone goes by their driver's name) or player ids.

**Friends leagues** (`src/server/leagues.ts`): `/api/finish` saves each verified daily score once per player; a league adds up its members' scores from Monday to Sunday (UTC).

## Decisions made without asking (change any of them)

- **Timer**: 30 s per question in Normal, 25 s in Niche. Time in the picker doesn't count, and a reload doesn't reset the clock.
- **Keep guessing**: any wrong answer shows "That's incorrect" and you keep trying until the clock runs out. Your first correct answer scores. Running out of time is "Stalled" (0).
- **Five stages**: Tyre Blowout (10 pts, 100 m), Eliminated in Q2 (25, 400 m), Qualified for Q3 (50, 800 m), Race Winner (100, 1.5 km), Grand Slam (250, 3 km, the hidden gem). Results saved under the old tiers are mapped onto these.
- **Red Flag** rule on: reusing an answer you already scored today asks you for a different one.
- **Planned for multiplayer: PartyKit (Cloudflare)**. The Engine Blow Party fuse has to run on the server, so each room needs a process that stays alive. Vercel functions can't hold WebSockets, and Supabase Realtime relays messages but can't run a timer.
- **Animation**: Motion (Framer Motion) for the interface; a hand-written 2D canvas engine for the race scene (no game library, so the bundle stays small).
- **Fonts** (Titillium Web, Barlow Condensed) are self-hosted via @fontsource: no third-party requests.
- **Indianapolis 500** rounds (1950–60) count, because they're official World Championship races. Indy-only drivers get low familiarity and are never chosen as gems.

## Project layout

```
data/generated/      built JSON (committed): drivers, constructors, circuits, engines, GPs, races, daily pool
data/manual/         hand-curated inputs (aliases, fame, denylist, display names)
scripts/             build-data, build-daily-pool, validate-data, audit-answers, fetch-f1db, fetch-pageviews
src/server/          the server-only game (answers live here) + HTTP helpers
src/app/api/         puzzle · answer · recognise · grid
src/lib/data/        types, F1DB class, Node loader, validation
src/lib/scene/       race scene engine + car drawing
src/lib/matcher/     normalise, distances, phonetics, resolve
src/lib/game/        tiers.config, familiarity.config, scoring, evaluate, facts, prompt templates
src/lib/daily/       deterministic schedule
src/lib/unlimited/   procedural generator
src/lib/client/      API calls, garage, scene controller, storage, settings, audio synth, progress & stats, sharing
src/components/      App shell, RaceScene, Menu, GarageSetup, DailyGame, Hud, PromptCard, StageCard, DriverCam, Results, …
tests/               Vitest      ·      e2e/   Playwright
```

## Deploy

**Vercel**: import the repo; the framework preset is Next.js. The game needs its API routes, so it is no longer a static export. No environment variables are needed yet.
**Supabase** (stage 4): see `.env.example`.

## Credits

F1 data © the f1db contributors, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Game concept inspired by [Krillion](https://krillion.io). No official logos, liveries or driver photos are used; the cars wear plain team colours and are drawn from simple shapes.
