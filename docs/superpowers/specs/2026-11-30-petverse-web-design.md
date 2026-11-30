# PetVerse Website + Intake Firmware — Plan

## Context
PetVerse (COSC111B IoT, CvSU Imus) is a vet-intake prototype. An ESP32 reads a pet's NFC tag (RC522), weighs it (50 kg load cell + HX711), shows status on a 3.5" ILI9488 TFT, and should save each weight under the right pet and visit (PDF §3). All parts work on the bench (`petverse_check.ino`). The record service and the real intake flow don't exist yet.

**What we'll build, in one Next.js project:**
- a clinic intake web app the ESP32 talks to
- a public showcase page
- Terms and Privacy pages
- new intake firmware

It runs **locally first** and can move to the cloud later.

**Your requirements:**
- It must not look vibe-coded.
- **No gradients anywhere.**
- Include **cat elements**.
- Use **skills and agents** to build it.

## Findings from the PDF and the .ino
- **The firmware is only a parts checker.** It has no pet lookup, session, stability check, measurement_id or POST. PDF Stages 4 and 5 are still to do.
- **The PDF's hardware list is out of date.**
  - The display library is Arduino_GFX, not TFT_eSPI.
  - The build adds a blue LED (GPIO 14, Wi-Fi), a buzzer (GPIO 16) and a button (GPIO 17; hold 2 s to tare).
- **The Wi-Fi password is hard-coded** (.ino lines 33–34), which breaks the PDF's own rule. It moves to a git-ignored `secrets.h`. The comment's "Trolli" also doesn't match the SSID in the code.
- The calibration factor survives a restart (Preferences). The tare offset doesn't, so the scale re-tares at boot.
- The PDF already defines the record fields, idempotent IDs, pet/visit consistency, tests T01–T10 and the metrics (MAE, tag-read %, association %). They are used as the spec.

## Tech stack
- **Next.js 15 + TypeScript.** There are two root layouts:
  - `(site)`: the showcase and legal pages, built from the **design-taste-frontend** kit, which is copied byte for byte into `public/assets`.
  - `(staff)`: the staff app, in Tailwind v4 and shadcn, restyled with the same tokens.
- **SQLite + Drizzle** (Postgres or Neon later).
- **SSE** for live data, with Zod on every API body.
- **Recharts**, styled using the `dataviz` skill.
- Auth: a staff passcode in a cookie, plus a per-device `X-Device-Key` header.
- Firmware: Arduino_GFX, MFRC522, HX711, HTTPClient and ArduinoJson.
- Node 22+ (`/opt/homebrew/bin`).

## Design rules (anti-slop, enforced by `scripts/design-lint.mjs` + Playwright style sweep in `npm test`)
1. **No gradients.**
   - No `*-gradient()` with different colour stops.
   - No Tailwind `bg-linear-*`, `bg-radial-*`, `bg-conic-*` or `from-`/`via-`/`to-` classes.
   - No SVG gradients, shimmer skeletons or area fills.
   - On the showcase, the skill's gradient-based extras are skipped: shader effect, CSS grounds, pulsing diagram cards, the `centred` hero mask. Every background is a flat colour.
2. No glass or blur effects. No purple or violet (a hue check). No emoji.
3. No decorative blobs, three-icon feature grids, "Welcome back" greetings, exclamation marks or invented figures.
4. One accent, **flat teal `#0F766E`**, the colour already on the TFT and the parts-check page, on a warm neutral background. Status colours always come with a word and an icon.
5. Tabular numbers for every weight, ID or time. Dense tables (40 px rows), no card inside a card, no card shadows, one radius scale, 150–200 ms state transitions only.
6. Charts are flat lines and marks, labelled directly, with units on each axis.

## Cat elements (tasteful, functional)
1. **Ear-notch logo:** a flat teal square with two triangle notches that read as cat ears. It is used in the nav, the favicon, the sidebar and the TFT header.
2. **Paw-pad stability glyph:** four toe pads fill as samples settle and the main pad fills when the weight is stable, always with text beside it ("Steady, 6 of 8 samples"). The TFT shows the same glyph.
3. **Cat and dog scale ruler:** cats get 0–10 kg with 0.1 kg ticks, dogs get 0–50 kg. It switches on the scanned pet's species.
4. **Carrier weighing:** taring with a carrier already on the platform saves the record as "Weighed in carrier". This adds a `tare_mode` column (an extension to the PDF schema).
5. **Real cat photographs** on the showcase (stand-ins until the team photographs its own setup), never drawn cats.
6. **Seed data:** Puspin and Aspin cats and dogs with realistic weights, and one cat with a downward weight trend.
7. Lucide `Cat` and `Dog` icons in the species column, and short empty states such as "No pet on the scale. Tap a tag to start."

## Showcase (`/`), built with design-taste-frontend
- Page kind is **tech** (hardware). The brand palette uses the firmware teal. The hero and the 1–2 "moments" come from the skill's deal; a pick that uses a gradient is dealt again.
- H1: **"NFC intake scale for vet clinics"**.
- First-screen fact: "Reads the pet's tag, weighs up to 50 kg and saves the weight to today's visit."
- Main action: **"Read the project report"** (the PDF).
- Sections:
  1. Hero with a photo and a small live weight readout
  2. The problem
  3. The real Live Intake UI in an app frame
  4. Hardware: a close-up photo of the parts with the real pin table (no drawn SVG)
  5. Validation figures from the DB, showing "pending" until tests are run
  6. The team (names from the PDF)
  7. Closing section and footer
- The gate runs against `next build && next start -p 3101` until it reports `GATE: PASS`.

## Terms (`/terms`) and Privacy (`/privacy`)
Both are templates, not legal advice. Each page opens by saying it is a student project and hasn't been reviewed by a lawyer. The only contact is `privacy@petverse.example`.

**Privacy covers:**
- what is collected: pet details, owner name and phone, tag UID, weights, device diagnostics, one staff cookie
- what is not collected
- the purpose, and the legal basis under the **Data Privacy Act of 2012 (RA 10173)** with owner consent
- storage on a local SQLite file on the LAN, and who can see it
- security, stated honestly
- retention: deleted at the end of the term or within 30 days of a request
- data-subject rights, and complaints to the NPC
- the 72-hour breach notice
- changes to the notice, and contact

**Terms covers:**
- that this is a student prototype
- **not veterinary advice:** check doses on a calibrated scale
- animal safety: 50 kg maximum, never leave an animal alone on the platform, use a carrier for cats
- authorised staff only, and staff duties
- no uptime promise
- IP and credits
- no warranty
- Philippine law
- changes to the terms

A `/credits` page lists the photo credits.

## Staff app (`/app`)
- **Live Intake:**
  - a large tabular weight with the paw glyph
  - the species ruler and a 30 s sparkline
  - the pet card and the save status
  - an inline "Register this tag" panel
  - a carrier badge
- **Pets:** a table, and pet detail with a weight-history chart.
- **Visits:** the queue.
- **Tags:** assign and unassign.
- **Device:** heartbeat, RSSI and parts health.
- **Validation:**
  - T01–T10 checklist and trial entry
  - MAE, spread and tag-read %
  - scatter with a y = x line, error and return-to-zero charts
  - CSV export for PDF §7

## Data model and API (from PDF §3)
**Tables:**
- `pets`
- `tags` (uid, nullable pet)
- `visits`
- `measurements` (unique measurement_id, pet_id, visit_id, device_id, weight_kg, captured_at, save_status, tare_mode)
- `devices`
- `scan_events`
- `validation_trials`

**API:**

| Endpoint | What it does |
|---|---|
| `POST /api/device/heartbeat` | Every 10 s |
| `POST /api/device/live` | About 2×/s, sent to SSE only |
| `POST /api/device/scan` | Returns the pet and its open visit, or 404 for an unknown tag (the scan is logged either way) |
| `POST /api/measurements` | Idempotent. A duplicate ID returns the existing record; a pet/visit mismatch returns 400. |

The TFT shows **Saved** only after a 2xx response. The contract is frozen in `src/contracts/device.ts` and `docs/api.md`.

## Intake firmware (`firmware/petverse_intake/`)
- Reuses the pin map, TFT helpers, beep/blink and calibration code from `petverse_check.ino`.
- State machine: `BOOT_CHECK → READY → LOOKUP → PET_SHOWN → WEIGHING → STABLE → SAVING → SAVED|FAILED`.
- Stable means 8 samples within ±0.05 kg and above 0.2 kg.
- ID is `device-bootCount-seq`, and a retry reuses the same ID.
- Button: short press confirms or retries; a 2 s hold tares (carrier mode if a pet is shown).
- LEDs: green = saved, red = error or unknown tag, blue = Wi-Fi.
- The pure logic lives in `intake_logic.h`, with host `g++` tests. Secrets go in `secrets.h`.

## Execution with skills and agents
Run `superpowers:writing-plans` first, then `superpowers:subagent-driven-development` and `dispatching-parallel-agents`. Each work package has its own worktree and its own files.

- **Wave 0** (me):
  - git init and the scaffold
  - schema and the frozen contracts
  - typed stubs and the kit sync
  - design-taste-frontend steps 1–4: copy, deal, tokens
  - the ear-notch mark
- **Wave 1** (5 agents in parallel):

  | Package | Work | Skill |
  |---|---|---|
  | A | API, data, SSE and seed | TDD |
  | B | Fake-device simulator | TDD |
  | C | Firmware | TDD on host logic |
  | D | Showcase and legal pages | design-taste-frontend, full gate |
  | S | App shell, primitives and design lint | frontend-design, impeccable |

- **Wave 2** (3 agents in parallel):

  | Package | Work | Skills |
  |---|---|---|
  | E1 | Live Intake | frontend-design, dataviz, impeccable |
  | E2 | Pets, Visits, Tags and Device | frontend-design, dataviz, impeccable |
  | F | Validation and metrics | TDD, dataviz |

- **Wave 3** (me):
  - merge A, B, S, C, E1, E2, F, then D
  - verification-before-completion, then `run`, then requesting-code-review
  - re-run the gate

## Verification
1. `npm test`:
   - duplicate ID → 1 row
   - wrong visit → 400
   - unknown UID → 404 and logged
   - bad key → 401
   - the metric maths
   - token parity
   - design lint: no gradient, blur, purple or emoji
   - host g++ firmware logic tests
2. A Playwright style sweep of every route at 1440 and 390 in light and dark: no gradient or backdrop filter in computed styles, tabular numbers, axe contrast.
3. Skill gate on `/` until `GATE: PASS`, plus copy-lint and consistency on `/terms`, `/privacy` and `/credits`. Screenshots at 1440, 1024, 820, 768 and 390.
4. `impeccable` critique and `ui-ux-behaves:review` on Live Intake, Pets and Validation.
5. Fake-device end-to-end:
   - SSE live update
   - Saved
   - kill the server mid-save → FAILED (T08)
   - retry → 1 row (T09)
   - no owner data on the public stream
6. Real ESP32 (`next start -H 0.0.0.0`):
   - tag, then weight, then button → Saved on the TFT and on the web
   - unknown tag (T03)
   - carrier tare
   - reboot (T10)
   - log T01–T10 and export the CSV
