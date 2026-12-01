# PetVerse Weight — clinic web app

Next.js app for the PetVerse scale (ESP32 + RFID + load cell). Pages follow the **Interface Guide (Nov 30, 2026)**:
Login, Live intake, Vet queue, Pet profile, Visit record, Due list, Flags and Admin.

## Run

```bash
cp .env.example .env.local   # set DATABASE_URL, STAFF_PASSCODE / DEFAULT_STAFF_PASSWORD and DEVICE_KEYS
npm install
npm run db:migrate           # create / update the tables in Supabase
npm run dev                  # http://localhost:3000 (also on the LAN for the scale)
```

## Database (Supabase)

All data (pets, tags, visits, readings, flags, care records, staff accounts, audit log) lives in Supabase Postgres,
reached through `DATABASE_URL`: Supabase → **Connect** → Session pooler (port 5432), with the database
password filled in. Use the session pooler, not the transaction pooler (6543): the app is one long-running server,
and under the transaction pooler postgres-js queries can stall forever and freeze navigation. Migrations are in `drizzle/` (`npm run db:generate` after editing `src/db/schema.ts`, then
`npm run db:migrate`). Row-level security is on with no policies, so the Supabase REST API (publishable key) cannot
read the tables; the app connects as the owner and is not affected.

The scale still talks to this app over the LAN (`SERVER_URL` in the firmware's `secrets.h`); the app writes each
heartbeat, scan and reading to Supabase and pushes it live to open pages.

Moving from the old local SQLite file: `npm run db:import-sqlite` copies `data/petverse.db` into an empty Supabase
database (keeps ids; refuses to run if any table has rows). Stop `npm run dev` first so the file is not changing.

Pet photos stay on disk in `data/pet-photos/` (or `PET_PHOTO_DIR`). Tests use an in-memory Postgres (PGlite) and never
touch `DATABASE_URL`.

## Sign in

Staff sign in with **email + password**; the role (assistant, vet, admin) comes from the account and picks the
first screen (assistant → Live intake, vet → Vet queue, admin → Admin). Only admins can open Admin.

On first start with no accounts, three are created:

| Email | Role |
| --- | --- |
| `assistant@petverse.local` | Assistant |
| `vet@petverse.local` | Vet |
| `admin@petverse.local` | Admin |

Their password is `DEFAULT_STAFF_PASSWORD`, or `STAFF_PASSCODE` when that is not set. Change them in **Admin → Users**.
Sessions are signed with `SESSION_SECRET` (falls back to `STAFF_PASSCODE`).

## Weight checks

- A reading 10% or more from the pet's last kept weight shows the amber **weight watch** badge.
- More than 20% off is **held for checking**: a weight flag opens on Live intake and Flags (Confirm, Reassign, Re-weigh).
- Scanning a tag no pet owns raises an **unknown tag** flag; link it in Admin → Tags or on Flags.

## Demo data (Interface Guide sample pets)

`npm run db:seed -- --yes` **wipes every table in Supabase** and loads Lurie (tag 1 `04A1B2C3`), Lucky (tag 2 `04B7C8D9`)
and Choco (tag 3 `0499AA11`, starts unlinked). Never run it against a database with real pets; point `DATABASE_URL` at a
separate Supabase project for demos. (`npm run db:clear -- --yes` deletes pets, visits and readings but keeps accounts.)

```bash
npm run fake-device -- --uid 04A1B2C3 --target 4.0   # wrong-record test: Lucky on Lurie's tag → +33%, held
npm run fake-device -- --unknown                     # Choco's unregistered tag → unknown-tag flag
```

## Checks

```bash
npm test             # vitest
npx tsc --noEmit
npm run lint:design  # no gradients, blur only via .glass, etc.
```
