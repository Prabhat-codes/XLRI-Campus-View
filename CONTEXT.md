# XLRI Campus View: context

Why things are the way they are, feature by feature, so any AI (or person) can pick this up from this file alone.
README.md covers how to run and deploy it. Written 17 Dec 2026 from the code, git history, README, the Notion
project page and past Claude sessions; anything marked "(reconstructed, check)" is a best guess.

Live: https://xlri-campus-view.vercel.app (Vercel project xlri-campus-view, GitHub Prabhat-codes/XLRI-Campus-View).
Static three.js site in `site/`, no build step.

## The map
- **What:** 3D map of the XLRI Jamshedpur campus and ~5 km around: buildings from footprints, satellite ground, trees, roads, labels, a time-of-day slider.
- **Why this way:** a browser site with no install, light enough for phones (phones get a lighter "LITE" map). Data is baked offline by `tools/bake.py` into `site/data/` so the site needs no server.
- **Dropped:** a true blur outside campus. It would need an extra full-screen pass, too heavy for phones, so the area outside campus is greyed and dimmed instead.

## Zoom, pinch and touch (Dec 2026)
- **What:** the page itself never zooms. Pinches and Ctrl+wheel anywhere go to the map, and they're ignored while the map loads or flies. On phones, a quick tap opens the label under the finger.
- **Why:** pinching over labels or cards used to zoom the whole page.

## Campus edge and dimming
- **What:** a soft glowing line along the campus boundary, and everything outside it drawn greyer.
- **Why:** to keep the eye on campus. This was part of the 15-item change list in Dec 2026.

## Place cards, directory and Ask Me Anything
- **What:** hover or tap a label to get a card with a description, hours and tags. Ask Me Anything is a chat that runs in the browser and matches questions against `site/data/places.json`; it has no server and no API key.
- **His input:**
  - The separate search button was removed and search was folded into Ask Me Anything: "Let's try and shift everything that's from the search ... into the ask me anything itself."
  - Live results while typing were then removed, because they were "getting triggered for no reason".

## Login and phone numbers (Supabase, Dec 2026)
- **What:**
  - Phone numbers only show to logged-in people.
  - There's a top-right person icon with a "Log in" button, which opens a panel. The panel has a busy spinner, shakes on errors, and shows a tick on success. Once logged in, the button shows a centred initials chip.
  - Logins and data live in the Supabase project xlri-campus-view-admin.
  - Usernames map to fake emails `<username>@users.xlri-map.app`.
  - The admin page is at `/admin`, and the admin-users API is described in the README.
- **Why:** this moved off a Google Sheet and Apps Script. He wanted "an actual area where they can just log in without actually having been prompted after clicking on something", so the always-visible top-right button was chosen (option 1).
- **Decided:** the login is shared across browser tabs (Supabase's default). He said "Keep it shared".
- **Short addresses:**
  - `/admin`, `/store` and `/store-qr` are Vercel rewrites.
  - `/admin.html` redirects to `/admin`, because no QR code uses it.
  - `store.html?s=` must keep working, because printed store QR codes point at it.
- **Secrets:** they live in `tools/private/` (git-ignored). There's a demo account for his professor, "prof.demo"; remove it after the demo.

## Menus
- **What:**
  - Bottom right: a hamburger menu (places, time of day, about), with the GPS "you are here" button above it.
  - Top right: only the person icon.
  - The Ask Me Anything button sits bottom left. It was moved down once the coordinates box under it was removed.
- **His input:** "the building, the clock, and the info icon, I'd like to shift all these three into like a hamburger menu ... and the GPS button should stay."

## Terrain (17 Dec 2026, live)
- **What:**
  - The ground follows real heights, and buildings, trees, roads, labels, the campus edge and the GPS dot sit on it.
  - Campus is about 130–160 m above sea level. The Football Ground is about 20 m below the Admin block, and the river valley lies to the north.
  - `?relief=2` exaggerates the slopes and `?relief=0` gives the old flat map.
- **How:** `tools/fetch_terrain.py` pulls AWS Terrain Tiles (SRTM, ~30 m), smooths them and writes `site/data/terrain.bin` (20 m cells). In `main.js`, `H(x, y)` gives the height at a point, and `raiseOntoTerrain()` lifts everything onto it.
- **Why:** the idea came from the Aleph reel in his Notion. He said "do 1 and 3 both"; 1 was terrain.
- **Gotcha:** the flat plane beyond the mapped square must sit under the lowest ground, or it covers the valley as a dark patch.

## 360° Street View (tried 17 Dec 2026, dropped)
- **What was tried:**
  - A "360° Street View" button on place cards opened a full-screen viewer of the nearest Google Street View panorama.
  - It used 23 panoramas from Jul–Aug 2025, fetched with Aleph (github.com/Belluxx/Aleph), covering 31 of 37 spots.
- **Dropped:** he tried it locally and said "nah remove the 360 preview". It was never pushed. Things to remember if it comes up again:
  - The photos were taken from roads, so some spots only showed a wall.
  - Using it means publishing Google imagery, which is outside Google's terms.
- **Left on the laptop:** the panoramas in `raw/streetview/` (git-ignored, with `index.json` holding positions and headings) and `tools/make_streetview.py`. The viewer code (`site/sv.js`) was deleted.

## Site health: visits and errors (22 Dec 2026)
- **What:** `/admin` has tabs now. The first, Site health, shows who is on the site now, visitors today / 7 / 30 days, a 30-day chart, pages, how far people get (map, place, question, login), places opened most, devices, rough cities, the last 20 visits, and errors. Each error is one row with a count, a status (New, Investigating, Fixed, Won't fix) and a fix note. An error marked Fixed goes back to New if it happens again.
- **His input:** "own admin dashboard I want, error reporting I want." The detailed specs are on the Notion project page.
- **How:** `site/health.js` on every page → `api/t.mjs` on Vercel → `track_visit` / `report_error` in Supabase. Only admin logins can read it (`site_stats`).
- **Why this way:**
  - Supabase instead of PostHog (the spec said pick one): already there, no third party, no cookies. The cost is no session replay.
  - Errors go to Supabase and this dashboard, not to the Notion "Error log" database in the spec. That database doesn't exist yet and would need a Notion token kept in Vercel. It can be added later as a copy.
  - The small Vercel function exists because only Vercel knows a visitor's rough city. Session replay and scroll depth were left out (the map doesn't scroll).
- **Privacy:** no cookies, nothing stored on the device. A visitor is a hash of IP + browser with a random salt that changes monthly; the IP is never stored. Emails and phone or roll numbers are stripped in the database. People on one wifi with the same browser count as one. /admin is never counted as a visit.
- **When the map can't start:** `site/start.js` shows the place list, cards and Ask Me Anything with a "Try again" button instead of a stuck loading screen. Other errors show one calm line for a few seconds.

## Load size and site basics (22 Dec 2026)
- **What:** 2.6 MB of map data before the map shows, down from 7.8 MB. The map opens on small copies (`ground-small.webp`, `campus-small.webp`, made by `tools/make_previews.py`), then swaps in the untouched originals.
- **His input:** "Bigger load. Sure ... without actually compromising on quality". So the originals were not re-encoded: at the same quality WebP and AVIF saved almost nothing.
- **Also done from the 17 Dec audit:** three.js and fonts kept in the repo, page heading, main landmark, canonical link, robots.txt, sitemap, structured data, 404 page, favicon, 1200x630 share image, and the control hint moved to the bottom (shorter on phones).
- **Left alone on purpose:** browser page zoom stays off (see Zoom above). He said "I don't see what the issue is". No minifying of our own files: there is no build step and Vercel compresses them.
- **When the address changes to map.xlri.ac.in:** update the canonical, og, twitter and JSON-LD addresses in `index.html`, plus `robots.txt` and `sitemap.xml`.

## First Circle (separate project)
- First Circle is a game layer built on Campus View. The live site is https://xlri-campus-quest.vercel.app, and it has its own Supabase project, first-circle.
- `first-circle-port-prompt.md` (repo root, untracked) is a brief for rebuilding it on the current Campus View. Don't edit Campus View for it.

## Log
- 2026-11-12: first version, campus directory, assistant, restaurants, store status, installable app (from git history).
- 2026-11-27: made-by credit, GPS "you are here".
- 2026-12-04: Vercel Web Analytics.
- 2026-12-08: Supabase logins and backend, Log in button, hamburger menu, search moved into chat; /admin addresses; login polish.
- 2026-12-16: Street View panoramas downloaded locally; terrain test.
- 2026-12-17: terrain and 360° Street View built and tested locally (desktop and phone); CONTEXT.md created.
- 2026-12-17: 360° Street View removed at his request; terrain kept.
- 2026-12-17: terrain pushed live.
- 2026-12-22: Site health dashboard, error reporting, lighter load and the 17 Dec audit fixes built on branch `site-health` and tested locally. The database part is already applied. Pushed live the same day on his "Push it live"; live map, visit count, city and a test error all checked.

## Per-folder Supabase link (.mcp.json), 29 Dec 2026
- What: `.mcp.json` gives any Claude Code session opened in this folder a Supabase server named `supabase-campus-view`, locked to this project (ref emdgbvftdjiyozwncgij) and read-only.
- Why: his standing rule since 29 Dec 2026, "this should be across all projects i do rn and in the future". He runs two Claude accounts on the laptop, and per-folder access means neither has to switch connectors.
- Token: a Supabase personal access token in the Windows user variable `SUPABASE_CAMPUS_VIEW_PAT`, set by him with setx. Never in the repo.
- Log: 29 Dec 2026, added .mcp.json (Claude, main app). Not yet tested.

## Folder location, 30 Dec 2026

- The repo now lives at `D:/Projects/XLRI-Campus-View` (moved from `D:/MBA/XLRI/XLRI-Campus-View` on his ask: "bring over campus quest and campus view to projects itself"). Git, the Vercel link and `.mcp.json` move with the folder; nothing in the code depended on the old path.
- Log: 30 Dec 2026, folder moved (Claude, main app).

## Copy of the database in the Portfolio Supabase project, 30 Dec 2026

- What: every table and row of this project's Supabase (public schema) was copied into the schema `campus_view` of the "Portfolio website" project (ref wabwirmejlvqorsjzokv, org "prabhat's projects", the same Supabase account as Kaamana). Fingerprints of all tables matched the original.
- Why: his ask, "just copy the tables and create them as new in the same project", so the data also sits under the Supabase login whose token works in both Claude apps.
- What it is not: a switch. The live site still reads and writes the original database (Reboot org), so the copy goes stale from 30 Dec. Logins (auth users), access rules, functions and triggers were not copied, only table structure, primary keys and rows.
- Locked down: the schema is not usable by the public (anon) or logged-in keys, and every table has row level security on.
- Local copy of the same export: `D:\Backups\Supabase\2026-12-30\campus_view.json` (has phone numbers; not in git).
- Log: 30 Dec 2026, copied (Claude, main app).

## Switch to the shared Portfolio Supabase project (in progress, 30 Dec 2026)

- His words: "switch them to his one" (this one: the Portfolio website project, ref wabwirmejlvqorsjzokv, same Supabase login as Kaamana).
- Built there, in schema `campus_view`: every table with defaults, keys, links and indexes; all functions (search_path pointed at the schema); access rules; permissions; row level security. Schema added to the Data API list (public, graphql_public, campus_quest, campus_view). Admin server function redeployed as `campus-view-admin-users` (the old name clashed between the two sites), limited to this site's own logins because the login list is shared with Kaamana and the other campus site.
- Code on branch `switch-to-portfolio-db` (not main, so nothing is live yet): new URL and public key, `db: { schema }` on the client, Accept-Profile/Content-Profile on plain REST calls, realtime schema, the new function name.
- Tested on localhost and by API: reads, access refusals for visitors, visit and error counting (test rows deleted).
- Left before going live: logins copied with their password hashes, a fresh copy of the data right before the switch, then merge to main and deploy on his go.
- Log: 30 Dec 2026 (Claude, main app).

- 30 Dec 2026, live: switched on his "Yes, go live". Checked the old database had no changes since the copy and that logins matched, merged nothing (no writes during the switch), published (deploy automatic on push to main), and checked the live site against the new project: public reads and visit counting work; signed-in Campus View pages were not tested live. The old project stays as it is, unused, as a fallback. `.mcp.json` now points at the Portfolio project (same token variable). Rollback if ever needed: revert the switch commit on main and redeploy; data written after the switch would then need copying back.

## Food wording and data export (30 Dec 2026)
- Restaurants show one "Recommended" list. The "unconfirmed" text and the hollow pins are gone, on his words: "remove 'unconfirmed' from the food menu places" and "trust that whatever chats i had given you and whatever you had gotten is correct". The old flags (`t`, `confirmed`) stay in `restaurants.json`, unused.
- Data export for someone building their own database: `python tools/private/export/make_export.py` writes `xlri-campus-data.zip` (contacts, places, dishes and a guide). It is in the git-ignored private folder because it holds real phone numbers. Logins, passwords, feedback, questions and visit data are left out on purpose.
- Log: 30 Dec 2026, wording tested locally on all 25 restaurant cards, then pushed live on his "Push it live" and checked there; export test-loaded into a database.
