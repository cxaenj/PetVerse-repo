# PetVerse Web + Intake Firmware Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local-first Next.js app that serves as the PetVerse record service, with a staff intake app, a public showcase, and Terms/Privacy pages, plus ESP32 intake firmware that saves weights to it.

**Architecture:**
- One Next.js 15 project lives in `web/` and has two root layouts:
  - `(site)`: built from the design-taste-frontend kit, loaded as plain files from `public/assets`
  - `(staff)`: Tailwind v4, restyled with the same tokens
- Data is SQLite through Drizzle. The ESP32 posts JSON to `/api/device/*` and `/api/measurements`.
- An in-memory bus fans events out over SSE.
- The firmware in `firmware/petverse_intake/` runs a state machine. Its pure logic lives in `intake_logic.h` and is tested on the host with g++.

**Tech Stack:**
- Next.js 15, TypeScript, Tailwind v4, Drizzle, better-sqlite3, Zod, Recharts, lucide-react
- Vitest for tests, Playwright for the style sweep
- Arduino ESP32 with Arduino_GFX, MFRC522, HX711 and ArduinoJson

**Spec:** `docs/superpowers/specs/2026-11-30-petverse-web-design.md`

## Global Constraints
- Use Node ≥ 22 by running `export PATH="/opt/homebrew/bin:$PATH"` first.
- No gradients:
  - no `*-gradient(` with differing stops
  - no Tailwind `bg-linear-*`, `bg-radial-*`, `bg-conic-*`, `bg-gradient-*`, `from-*`, `via-*` or `to-*`
  - no SVG `<linearGradient>` or `<radialGradient>`
  - no Recharts `<Area>` fills
- No `backdrop-filter`, no `blur-*`, no purple/violet/indigo/fuchsia/lavender, and no emoji in source or copy.
- The only accent is flat teal `#0F766E`. Status colours (green-700, red-700, amber-700) always appear together with a word.
- Every weight, ID or time carries `data-num` and uses `font-variant-numeric: tabular-nums`.
- No card shadows, no `rounded-2xl` or `rounded-3xl`, and no `animate-bounce` or `animate-ping`.
- Never edit files under `web/public/assets/` (the kit copy).
- Secrets never go into git: `firmware/**/secrets.h` and `web/.env*` are ignored.
- Every DB weight is in kg and has at most 3 decimals.
- Legal pages say they are a student-project template and have not been reviewed by a lawyer. The only contact address is `privacy@petverse.example`.

## Review Focus
1. **A tag UID in lower case or with separators**, e.g. `"de:ad:be:ef"`: the server normalises it to `DEADBEEF` before lookup. Test in Task A1.
2. **A measurement POST for a pet whose visit is closed**: the server returns 409 `visit closed`, and the TFT shows FAILED. Test in Task A1.
3. **An SSE client that disconnects**: it is unsubscribed, so the bus listener count goes back to 0. Test in Task A2.
4. **A negative or zero weight** (load cell wired backwards, empty scale): it is rejected with 400, and the firmware never reaches STABLE below 0.2 kg. Tests in A1 and C1.
5. **The device rebooting mid-session**: bootCount increments, so a new `measurement_id` can never collide with one from before the reboot. Test in C1.

---

## File Map (ownership per work package)
| WP | Owns |
|---|---|
| 0 (lead) | `web/package.json`, `web/src/db/schema.ts`, `web/src/db/client.ts`, `web/src/contracts/device.ts`, `web/src/lib/bus.ts` (interface + impl), `web/src/lib/metrics.ts`, `web/src/lib/uid.ts`, `docs/api.md`, `web/src/styles/tokens.css`, `web/public/site/site.css`, `web/public/brand/mark.svg`, the two empty root layouts, `web/scripts/sync-kit.mjs` |
| A | `web/src/app/api/**`, `web/src/server/**`, `web/src/db/seed.ts`, `web/tests/api/**`, `web/src/middleware.ts`, `web/src/app/(staff)/login/**` |
| B | `web/scripts/fake-device.ts` |
| C | `firmware/petverse_intake/**` |
| D | `web/src/app/(site)/**` (except `layout.tsx` head contract), `web/public/site/**`, `web/public/photos/**`, `web/.taste-skill/**` |
| S | `web/src/app/(staff)/app/layout.tsx`, `web/src/components/**`, `web/scripts/design-lint.mjs`, `web/tests/design/**` |
| E1 | `web/src/app/(staff)/app/live/**` |
| E2 | `web/src/app/(staff)/app/{pets,visits,tags,device}/**` |
| F | `web/src/app/(staff)/app/validation/**`, `web/src/app/api/validation/**`, `web/tests/metrics/**` |

## Shared Interfaces (frozen in Wave 0)

`web/src/contracts/device.ts` (Zod; exported types are the schema names without `Schema`):
- `IntakeState = 'BOOT_CHECK'|'READY'|'LOOKUP'|'PET_SHOWN'|'WEIGHING'|'STABLE'|'SAVING'|'SAVED'|'FAILED'`
- `HeartbeatSchema {device_id: string(1..32), fw_version: string, ip: string, rssi: int, parts: {rfid: bool, hx711: bool, tft: bool}, state: IntakeState}`
- `LiveSchema {device_id, weight_kg: number, stable: bool, stable_count: int 0..8, state: IntakeState, pet_id: int|null}`
- `ScanSchema {device_id, uid: string}`. The UID is normalised by `normalizeUid` from `web/src/lib/uid.ts`, which turns it into uppercase hex with no separators, 8 to 20 characters, or returns null.
- `ScanFound {pet_id, name, species: 'cat'|'dog'|'other', visit_id, last_weight_kg: number|null}`, `ScanUnknown {unknown: true, uid}`
- `MeasurementSchema {measurement_id: /^[A-Za-z0-9-]{3,64}$/, pet_id: int, visit_id: int, device_id, weight_kg: number >0 ≤60, tare_mode: 'empty'|'carrier'}`
- `MeasurementAck {saved: true, measurement_id, duplicate: boolean}`
- Errors are `{error: string}` with status 400 (validation), 401 (device key), 404 (unknown), 409 (visit closed or pet/visit mismatch).

`web/src/lib/bus.ts`:
- `type BusEvent = {type:'live'} & Live | {type:'scan', device_id, uid, pet: ScanFound|null, at: string} | {type:'saved', measurement_id, pet_id, weight_kg, tare_mode, at} | {type:'heartbeat', device_id, online: true, rssi, parts, state, at}`
- `publish(e: BusEvent): void`, `subscribe(fn): () => void`, `listenerCount(): number`. The bus is kept on `globalThis` so it survives HMR.

`web/src/lib/metrics.ts` (pure):
- `absError(ref, measured): number`
- `meanAbsoluteError(trials: {reference_kg, measured_kg}[]): number|null`
- `spread(values: number[]): number|null`, meaning max minus min
- `tagReadRate(scans: {matched: boolean}[], attempts: number): number|null`, as a percentage
- `associationAccuracy(correct: number, total: number): number|null`

`web/src/db/schema.ts` (Drizzle sqlite):
- `pets(id, name, species, breed, sex, birthdate, owner_name, owner_phone, notes, created_at)`
- `tags(uid pk, pet_id null, first_seen_at, registered_at null)`
- `visits(id, pet_id, reason, status 'open'|'closed', opened_at, closed_at null)`
- `measurements(measurement_id pk, pet_id, visit_id, device_id, weight_kg real, tare_mode, captured_at, time_source 'server', save_status 'saved')`
- `devices(id pk, name, last_seen, ip, rssi, fw_version, parts_json, state)`
- `scan_events(id, device_id, uid, matched_pet_id null, at)`
- `validation_tests(test_id pk 'T01'..'T10', status 'pending'|'pass'|'fail', notes, evidence_url, updated_at)`
- `validation_trials(id, test_id, reference_kg, measured_kg, notes, at)`

Server queries live in `web/src/server/queries.ts` (WP-A). Other WPs import only these:
- `listPets(q?)`
- `getPet(id)`, which includes visits, measurements and tags
- `listVisits({date?})`
- `listTags()`
- `listDevices()`
- `getPublicMetrics(): {mae_kg: number|null, trials: number, tag_read_pct: number|null, scans: number, saved: number}`
- `getValidation()`

Environment variables: `DATABASE_PATH=./data/petverse.db`, `STAFF_PASSCODE`, `DEVICE_KEYS=petverse-01:<key>`.

---

### Task 0: Foundation (lead, Wave 0)
- [ ] git init at repo root, with `.gitignore`.
- [ ] Scaffold `web/` with create-next-app (TS, App Router, src, Tailwind, no ESLint prompt), then add the deps listed above.
- [ ] Write `schema.ts`, `client.ts` and `drizzle.config.ts`. `npm run db:push` should create `data/petverse.db`.
- [ ] Write `contracts/device.ts`, `uid.ts`, `bus.ts` and `metrics.ts`, together with vitest tests in `web/tests/core/*.test.ts`:
  - `normalizeUid('de:ad:be:ef') === 'DEADBEEF'`
  - `normalizeUid('xyz') === null`
  - `meanAbsoluteError([{reference_kg:1,measured_kg:1.02},{reference_kg:2,measured_kg:1.97}])` ≈ 0.025
  - `spread([1,1.01,0.99]) ≈ 0.02`
  - `tagReadRate([{matched:true},{matched:false}],2) === 50`
  - bus subscribe, then publish, then unsubscribe gives `listenerCount() === 0`
- [ ] Write `docs/api.md` mirroring the contracts.
- [ ] Write `sync-kit.mjs`, which copies the skill `assets` into `web/public/assets`. Add the kit path to `.prettierignore`.
- [ ] Run the design-taste-frontend deal (brand palette, hero, moments, lists). Write `public/site/site.css` and `src/styles/tokens.css`, and record line 1 and line 2 in `web/PLAN.md`.
- [ ] Create the empty root layouts `(site)/layout.tsx` and `(staff)/layout.tsx`, and the `mark.svg` ear-notch mark.
- [ ] `npm test` passes. Commit.

### Task A1: Device API (WP-A, TDD)
**Files:** `web/src/app/api/device/{heartbeat,live,scan}/route.ts`, `web/src/app/api/measurements/route.ts`, `web/src/server/{auth,queries,device}.ts`, `web/tests/api/*.test.ts`
- [ ] Tests call the route handlers directly on a temp DB, with seed pets "Mingming" (cat, tag `04A1B2C3`) and "Bantay" (dog, tag `04D4E5F6`):
  - a scan of `"04:a1:b2:c3"` returns 200 with name Mingming and creates an open visit for today
  - a scan of `"0499AA11"` returns 404 `{unknown:true}`, logs a `scan_events` row and inserts a `tags` row with a null pet
  - posting the same measurement twice returns 201 then 200 `duplicate:true`, with 1 row stored
  - a visit that belongs to another pet returns 409
  - a closed visit returns 409
  - `weight_kg: 0` returns 400
  - a missing or wrong `X-Device-Key` returns 401
  - heartbeat upserts the `devices` row
- [ ] Implement until all of these pass. Each handler publishes the matching BusEvent. Commit.

### Task A2: SSE, staff auth, seed (WP-A)
- [ ] `GET /api/stream` (staff cookie required) streams every BusEvent as `data: <json>\n\n`, with a `: ping` every 15 s. It unsubscribes on abort. Test: after the request aborts, `listenerCount()` returns to 0.
- [ ] `GET /api/stream/public` streams only `{type:'live', weight_kg, stable, stable_count}` and `{type:'saved', weight_kg}`. Test: a published scan event never appears in it.
- [ ] Middleware protects `/app/**` and the staff APIs with an httpOnly cookie `pv_staff`, which `POST /api/login` sets when `STAFF_PASSCODE` matches. Also build the `/login` page.
- [ ] `src/db/seed.ts` seeds:
  - 3 cats (Puspin and Siamese mix) and 2 dogs (Aspin)
  - Mingming has 3 past visits at 4.6, 4.45 and 4.3 kg
  - 7 tags, 2 of them unassigned
  - validation tests T01–T10, all pending
- [ ] Add the `npm run db:seed` script. Commit.

### Task B1: Fake device (WP-B)
- [ ] `scripts/fake-device.ts` (run with `npx tsx`) takes the args `--base http://localhost:3000 --key <k> --uid 04A1B2C3 --target 4.3 [--kill-test]`.
- [ ] It sends a heartbeat, then scans the tag, then posts 12 live samples settling to the target with ±0.2 noise shrinking to ±0.01, then saves. With `--retry` it posts the same id twice.
- [ ] It exits non-zero on any non-2xx response, except the expected 200 duplicate. It validates every request against `contracts/device.ts` before sending. Commit.

### Task C1: Firmware logic + host tests (WP-C)
**Files:** `firmware/petverse_intake/intake_logic.h`, `firmware/test/test_intake_logic.cpp`, `firmware/test/run.sh`
- [ ] `StabilityWindow` holds 8 samples with `push(float)`, `count()` (consecutive samples within ±0.05 of their mean, 0 to 8) and `stable()`. `stable()` is true only when the count is 8 and the mean is ≥ 0.2.
- [ ] `makeMeasurementId(deviceId, bootCount, seq)` returns `"petverse-01-12-3"`.
- [ ] `IntakeMachine` transitions with the events `onScanFound`, `onScanUnknown`, `onSample`, `onConfirm`, `onSaveOk`, `onSaveFail`, `onTareHold`. Its rules:
  - a new scan clears an unsaved weight
  - `onConfirm` in FAILED retries with the same ID
  - `onTareHold` in PET_SHOWN sets `tareMode = CARRIER`
- [ ] Tests:
  - 8 samples at 4.30±0.01 give stable
  - 8 samples at 0.1 do not
  - a spike resets the count
  - an id after a reboot differs from the one before
  - an unknown tag after a weight drops the weight
  - a FAILED retry keeps the id
- [ ] `run.sh` compiles with `g++ -std=c++17` and runs. Commit.

### Task C2: Intake sketch (WP-C)
- [ ] `petverse_intake.ino` reuses the pins, TFT helpers, beep/blink and HX711 calibration from `petverse_check.ino`.
- [ ] Screens per state:
  - header in teal with the ear-notch mark drawn with `fillTriangle`
  - pet name and species
  - large weight
  - paw glyph: 4 toe circles filled by `stable_count/2`, plus the main pad
  - status line
- [ ] HTTP is done with HTTPClient and ArduinoJson against `SERVER_URL` from `secrets.h`, with the `X-Device-Key` header and a 5 s timeout.
- [ ] Network calls:
  - heartbeat every 10 s
  - live every 500 ms in PET_SHOWN, WEIGHING or STABLE
- [ ] Button: a press under 2 s confirms or retries; a hold of 2 s or more tares.
- [ ] LEDs: green on SAVED, red on FAILED or an unknown tag, blue for Wi-Fi.
- [ ] bootCount is stored in Preferences.
- [ ] Add `secrets.example.h` and `README.md` with the library versions. If arduino-cli is missing, the compile check is done by the user in the Arduino IDE. Commit.

### Task D1: Showcase + legal (WP-D, design-taste-frontend full run)
- [ ] Follow SKILL.md section 4 with kind `tech`, page type `product` and site-kind `tech`. Arm the gate with `--start http://localhost:3101/ --kind tech --category "NFC intake scale for vet clinics" --primary "Read the project report"`.
- [ ] Copy first:
  - h1: "NFC intake scale for vet clinics"
  - fact: "Reads the pet's tag, weighs up to 50 kg and saves the weight to today's visit."
- [ ] Sections: hero, problem, app-frame of Live Intake, hardware photo + pin rows, validation figures (`getPublicMetrics`, with a pending state), team (names from the PDF), close, footer (Privacy, Terms, Credits).
- [ ] Use stand-in cat and dog photographs from `photos.mjs search`. No drawn cats.
- [ ] Copy the PDF to `public/PetVerse_Prototype_Documentation.pdf`.
- [ ] Build `/privacy` and `/terms` with the sections from the spec, and `/credits`.
- [ ] The live readout island uses `/api/stream/public`.
- [ ] No gradient-based kit parts: deal again if a hero, ground or moment uses a gradient.
- [ ] Gate until `GATE: PASS` (at most 3 rounds). Run copy-lint on the legal pages. Commit.

### Task S1: App shell, primitives, design lint (WP-S)
- [ ] `scripts/design-lint.mjs` scans `src/**` and `public/site/**` for the Global Constraints patterns and exits 1 with `file:line rule` for each hit. Its tests use fixture strings: `bg-linear-to-r` fails, `linear-gradient(red, blue)` fails, `linear-gradient(currentColor, currentColor)` passes, a cat emoji fails, `backdrop-blur` fails, `text-violet-500` fails. Wire it into `npm test`.
- [ ] `(staff)/app/layout.tsx` has a sidebar with the mark and links (Live intake, Pets, Visits, Tags, Device, Validation) and a light/dark toggle.
- [ ] Components in `src/components/app/`:
  - `StatusBadge({tone:'ok'|'warn'|'bad'|'idle', children})`
  - `PawGlyph({count:0..8, stable:boolean})` with an aria-label
  - `SpeciesRuler({species, weightKg})`
  - `EmptyState({icon?, children})`
  - `DataTable` with a sticky header and 40px rows
  - `Num({value, unit, digits})`, which renders `data-num`
- [ ] Commit.

### Task E1: Live Intake (WP-E1)
- [ ] `/app/live` uses `EventSource('/api/stream')`. It shows:
  - a large `Num` weight
  - `PawGlyph`, `SpeciesRuler`, and a 30 s sparkline (Recharts `Line`, no area)
  - the pet card with the change from the last weight
  - save status
  - the carrier badge
  - on an unknown scan, a "Register this tag" inline form (choose a pet, then `POST /api/tags/assign`, which A provides)
  - an `EmptyState` "No pet on the scale. Tap a tag to start."
- [ ] Verify with fake-device. Commit.

### Task E2: Records pages (WP-E2)
- [ ] `/app/pets` is a searchable table with Cat/Dog icons. `/app/pets/[id]` shows the weight-history line chart, visits and tag. `/app/visits` is today's queue with close-visit (`POST /api/visits/[id]/close`). `/app/tags` handles assign/unassign. `/app/device` shows online status (last_seen < 30 s), RSSI and parts.
- [ ] The staff mutation routes go under `web/src/app/api/{tags,visits,pets}/**`. They are owned here and authorized by the A middleware.
- [ ] Commit.

### Task F1: Validation (WP-F)
- [ ] `/app/validation` has:
  - the T01–T10 table with status select and evidence link
  - a trial entry form
  - metric tiles: MAE, spread, tag-read %, association %, each with counts
  - a scatter of measured vs reference with a dashed y=x line
  - an abs-error per trial bar chart
  - CSV export (`/api/validation/export`)
- [ ] Tests:
  - CSV header is `test_id,reference_kg,measured_kg,abs_error_kg,at`
  - metrics read the DB correctly
- [ ] Commit.

### Task Z: Integration (lead)
- [ ] Merge the waves.
- [ ] Run `npm test`, then design-lint, then `next build`.
- [ ] Run the fake-device flows: normal, retry, and kill mid-save.
- [ ] Gate on `/`.
- [ ] Run the impeccable critique on `/app/live`.
- [ ] Do the final report.
