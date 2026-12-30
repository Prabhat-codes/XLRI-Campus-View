# XLRI Jamshedpur in 3D

A browser 3D map of the XLRI campus and about 5 km around it. Everything the site needs is in `site/` — plain HTML, CSS and one JavaScript module, no build step. Three.js 0.170 and the fonts are kept in `site/vendor/` and `site/fonts/`.

## Run locally

```bash
node tools/dev.mjs
```

Then open http://localhost:5173. This serves the site with its short addresses and runs `api/t.mjs`; visits and errors from it are saved as "dev", apart from the live numbers. `http://localhost:5173/?nowebgl` shows the page as it looks when the 3D map can't run. Questions typed into Ask Me Anything are saved to the real list, even from here.

## Deploy to Vercel

`vercel.json` already points Vercel at the `site/` folder, and `.vercelignore` keeps the raw downloads out of the upload.

- **CLI:** run `npx vercel` in this folder for a preview, `npx vercel --prod` to go live.
- **Git:** push this folder to GitHub and import the repo in Vercel. Leave every build setting at its default.

## What is in the map

| Layer | Source | Notes |
| --- | --- | --- |
| 33,820 building footprints | Overture Maps (Google Open Buildings, Microsoft ML Buildings, OpenStreetMap) | Heights are estimated from footprint size; none of the sources record them here. Named campus buildings use hand-set heights in `tools/bake.py`. |
| Campus buildings | Hand-traced from the satellite image, in `tools/campus_overrides.json` | 39 roof outlines with estimated heights; edit that file and rebake to adjust a shape or height. |
| Roads and footpaths (2,287) | OpenStreetMap contributors (ODbL) | Drawn as surfaces with class-based widths. Network cross-checked against Google Maps by eye; street names are hand-placed in `tools/bake.py` because OpenStreetMap has few here. |
| Building and place names, water | OpenStreetMap contributors (ODbL) | |
| Ground and roof imagery | Esri World Imagery | Zoom 17 for the whole area, zoom 18 over the campus (the sharpest available). Check Esri's terms before any commercial use. |
| 67,065 trees | Detected from green canopy in the satellite image | Positions are plausible, not surveyed. |
| Neighbourhood labels | Hand-placed in `tools/bake.py` | Approximate. |
| Campus directory | `site/data/places.json`, from students | Descriptions, search tags, opening hours (IST) and phone numbers behind the hover cards, the search box and the "Ask XLRI" assistant. Edit it directly; no rebake needed. Each `name` must match a map label. |

When you change anything in `site/data/`, bump `DATA_VERSION` near the top of `site/main.js` so returning visitors get the new files.

The assistant runs entirely in the browser (`site/places.js`): it matches questions against names, aliases and tags, and works out what is open from the current time in IST. It has no server and no API key.

## Backend (Supabase)

Everything that used to live in the Google Sheet is in the Supabase project **xlri-campus-view-admin**:
logins, the phone numbers only logged-in people see, feedback, Ask Me Anything questions, and the stores'
Open/Closed taps. Admin page: `/admin`. Database setup: `supabase/`. The admin password, API key and store
passwords are in `tools/private/` (git-ignored, this computer only).

### Create logins from a script (API)

```bash
curl -X POST https://wabwirmejlvqorsjzokv.supabase.co/functions/v1/campus-view-admin-users   -H "x-admin-key: YOUR_KEY" -H "Content-Type: application/json"   -d '{"action":"add","users":[{"username":"pgdm25042","name":"Riya Sen"}]}'
```

Returns `{"ok":true,"created":[{"user":"pgdm25042","pw":"..."}],"skipped":[],"failed":[]}`. A user's
`password` can be given instead of a random one. Other actions: `list`, `reset` / `remove` (with
`username`), `stores`, `store-password` (with `store`). The key goes only in the header; keep it out of the site.

### Update the phone numbers

Edit `tools/private/campus.json`, run `python tools/build_campus_data.py`, then run the generated
`tools/private/campus_upload.sql` in the Supabase SQL editor.

### Site health (visits and errors)

`/admin` opens on **Site health**: visitors, pages, how far people get, and errors with a status and a note.
`site/health.js` (every page) sends to `api/t.mjs` (Vercel function), which calls `track_visit` or `report_error` in Supabase.
Tables and functions: `supabase/migrations/20261222_site_health.sql`. No secret or environment variable is needed.

## Rebuild the data

The raw downloads live in `raw/` (not committed). To regenerate `site/data/`:

```bash
python -m venv tools/.venv
tools/.venv/Scripts/python -m pip install overturemaps pillow numpy
tools/.venv/Scripts/overturemaps download --bbox=86.1655,22.790,86.2145,22.835 -f geojson --type=building -o raw/overture_buildings.geojson
tools/.venv/Scripts/python tools/fetch_tiles.py
tools/.venv/Scripts/python tools/make_previews.py
tools/.venv/Scripts/python tools/bake.py
```

`raw/osm.json` is an Overpass API export of buildings, highways, water, parks and named amenities for the same bounding box.

To cover a different area, change the bounding box and origin at the top of `tools/fetch_tiles.py` and `tools/bake.py`.
