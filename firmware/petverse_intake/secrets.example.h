#pragma once
// Copy to secrets.h (git-ignored) and fill in. Never commit secrets.h.

// 2.4 GHz network only (the ESP32 cannot join 5 GHz).
const char *WIFI_SSID = "your-ssid";
const char *WIFI_PASS = "your-password";

// The PetVerse web app on your laptop: run `npm run build && npx next start -H 0.0.0.0`
// in web/, then use the laptop's LAN IP. No trailing slash.
const char *SERVER_URL = "http://192.168.1.10:3000";

// Must match one entry of DEVICE_KEYS=device_id:key in web/.env.local.
const char *DEVICE_ID = "petverse-01";
const char *DEVICE_KEY = "change-me";
