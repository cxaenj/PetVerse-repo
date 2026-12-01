# PetVerse device API (frozen contract)

Source of truth: `web/src/contracts/device.ts`. Firmware, `scripts/fake-device.ts` and the route handlers must all match this file.

All device requests: `POST`, `Content-Type: application/json`, header `X-Device-Key: <key>` (keys in `DEVICE_KEYS=device_id:key,...`). Times are set by the server (`time_source = "server"`).

Errors are `{ "error": "<message>" }`: 400 validation, 401 bad/missing device key, 404 unknown tag, 409 visit closed or pet/visit mismatch.

## POST /api/device/heartbeat  (every 10 s)
```json
{ "device_id": "petverse-01", "fw_version": "intake-0.1.0", "ip": "192.168.1.40", "rssi": -58,
  "parts": { "rfid": true, "hx711": true, "tft": true }, "state": "READY" }
```
→ `200 { "ok": true, "server_time": "<ISO>" }`

## POST /api/device/live  (~2×/s while PET_SHOWN / WEIGHING / STABLE; not stored)
```json
{ "device_id": "petverse-01", "weight_kg": 4.31, "stable": false, "stable_count": 5, "state": "WEIGHING", "pet_id": 1 }
```
→ `200 { "ok": true }`

`state` ∈ BOOT_CHECK, READY, LOOKUP, PET_SHOWN, WEIGHING, STABLE, SAVING, SAVED, FAILED. `stable_count` 0–8.

## POST /api/device/scan
```json
{ "device_id": "petverse-01", "uid": "04A1B2C3" }
```
UID is normalised (uppercase hex, separators removed, 8–20 chars). Every scan is logged in `scan_events`.
- Known & assigned → `200 { "pet_id": 1, "name": "Lurie", "species": "cat", "visit_id": 12, "last_weight_kg": 3.0 }` (opens today's visit if none is open and puts it at the back of the vet queue; `last_weight_kg` is the last *kept* reading from an earlier visit)
- Unknown or unassigned → `404 { "unknown": true, "uid": "0499AA11" }` (an unseen UID is added to `tags` with no pet, and one open "unknown tag" flag is raised for staff)

## POST /api/measurements
```json
{ "measurement_id": "petverse-01-12-3", "pet_id": 1, "visit_id": 12, "device_id": "petverse-01",
  "weight_kg": 4.31, "tare_mode": "empty" }
```
`measurement_id` = `<device_id>-<bootCount>-<seq>`, matching `^[A-Za-z0-9-]{3,64}$`. `weight_kg` > 0 and ≤ 60, stored rounded to 3 decimals. `tare_mode` ∈ empty, carrier.
- New → `201 { "saved": true, "measurement_id": "...", "duplicate": false, "held": false }`
- More than 20% off the pet's expected (last kept) weight → still `201` with `"held": true`: the reading is stored as `held` and a weight flag opens for staff (Confirm / Reassign / Re-weigh). Firmware may ignore `held`; it must still show Saved.
- Same id again → `200 { ..., "duplicate": true }` (no new row; retry-safe)
- Visit not this pet's, or visit closed → `409`

The TFT may show **Saved** only after a 2xx.

## Streams (browser)
- `GET /api/stream` (staff cookie): every bus event as SSE `data: <json>`.
- `GET /api/stream/public`: only `{type:"live", weight_kg, stable, stable_count}` and `{type:"saved", weight_kg}`. Never pet or owner data.
