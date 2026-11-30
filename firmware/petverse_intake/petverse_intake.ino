/*
  PetVerse - Intake firmware
  Tap a pet's tag, put the pet on the scale, wait for a steady weight, press the button.
  The weight is saved to the pet's visit on the PetVerse web app (docs/api.md).

  The decisions (stability, states, measurement ids, retries) live in intake_logic.h,
  which is tested on a laptop with firmware/test/run.sh. This file only does hardware,
  screen and HTTP.

  Libraries (Arduino IDE > Library Manager), versions this was written against:
    - GFX Library for Arduino  by Moon On Our Nation  1.7.0
    - MFRC522                  by GithubCommunity     1.4.12
    - HX711                    by Bogdan Necula       0.6.6
    - ArduinoJson              by Benoit Blanchon     7.4.3
  Board: ESP32 Dev Module (esp32 core 3.3.12)

  Pins (same as petverse_check.ino):
    TFT  CS 27, RESET 26, DC/RS 25, SDI(MOSI) 23, SCK 18, LED 3V3, VCC 3V3, SDO(MISO) not connected
    RC522 SDA 21, RST 22, SCK 18, MOSI 23, MISO 19, 3.3V, GND
    HX711 DT 32, SCK 33, VCC 3V3      Load cell: Red E+, Green E-, Black A+, White A-
    LEDs  green 4, red 13, blue 14 (each through 330 ohm to GND)
    Buzzer 16    Button 17 (other leg to GND)

  Button: press (under 2 s) = save / retry / finish.  Hold 2 s = tare
          (with a pet shown and nothing weighed yet, this tares the empty carrier).
  LEDs:   green = saved, red = not saved or unknown tag, blue = Wi-Fi connected.
  Serial (115200): "tare", "cal 1.000" (calibrate with a known kg), "status".
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <SPI.h>
#include <MFRC522.h>
#include <HX711.h>
#include <Arduino_GFX_Library.h>
#include <ArduinoJson.h>

#include "secrets.h"        // WIFI_SSID, WIFI_PASS, SERVER_URL, DEVICE_ID, DEVICE_KEY (copy secrets.example.h)
#include "intake_logic.h"   // StabilityWindow, IntakeMachine, makeMeasurementId

#define FW_VERSION "intake-0.1.0"

// ---------- Pins ----------
#define PIN_SCK      18
#define PIN_MISO     19
#define PIN_MOSI     23
#define PIN_TFT_CS   27
#define PIN_TFT_DC   25
#define PIN_TFT_RST  26
#define PIN_RC522_SS 21
#define PIN_RC522_RST 22
#define PIN_HX_DT    32
#define PIN_HX_SCK   33
#define PIN_GREEN     4
#define PIN_RED      13
#define PIN_BLUE     14
#define PIN_BUZZER   16
#define PIN_BUTTON   17

// ---------- Timing ----------
const unsigned long HTTP_TIMEOUT_MS = 5000;
const unsigned long HEARTBEAT_MS = 10000;
const unsigned long LIVE_MS = 500;
const unsigned long LIVE_BACKOFF_MS = 5000;   // after a failed live post, so a dead server does not stall weighing
const unsigned long HOLD_MS = 2000;
const unsigned long DRAW_MS = 250;
const unsigned long INACTIVITY_TIMEOUT_MS = 20000;  // 20s without activity exits the active tag session
const unsigned long SAVED_TIMEOUT_MS = 10000;       // 10s auto-reset after successful save

// ---------- Objects ----------
Arduino_DataBus *bus = new Arduino_HWSPI(PIN_TFT_DC, PIN_TFT_CS, PIN_SCK, PIN_MOSI, PIN_MISO, &SPI);
Arduino_GFX *gfx = new Arduino_ILI9488_18bit(bus, PIN_TFT_RST, 1 /* landscape 480x320 */, false);
MFRC522 rfid(PIN_RC522_SS, PIN_RC522_RST);
HX711 scale;
Preferences prefs;
IntakeMachine m;

// ---------- Status ----------
uint32_t bootCount = 0;
byte rfidVersion = 0;
bool hxSeen = false;
unsigned long hxLastOk = 0;
float currentKg = 0;         // latest reading, shown even when no pet is on screen
float lastActiveKg = 0;      // tracks weight changes for scale activity detection
unsigned long lastActivityMs = 0; // timestamp of the last user or scale activity
String lastUid = "";
String notice = "";          // overrides the status line until the next scan or press (unknown tag, errors)
bool noticeBad = false;
int savedVisit = 0;

// Colours (RGB565) - PetVerse Light Mode Theme (Milk, Cacao, Morello)
const uint16_t C_BG         = 0xFF9B;  // #FFF0DC Warm Milk background
const uint16_t C_CARD       = 0xFFFF;  // #FFFFFF Crisp White card panel
const uint16_t C_BORDER     = 0xDE56;  // #DFCBB0 Soft Cacao-tinted border
const uint16_t C_PANEL      = 0xF739;  // #F5E4CD Warm cream surface for badges/tiles
const uint16_t C_INK        = 0x40E4;  // #401E20 Deep Cacao text/headings
const uint16_t C_MUTED      = 0x7A8A;  // #785356 Muted Cacao secondary text
const uint16_t MORELLO      = 0xC8C9;  // #CA184D Signature Morello Cherry accent
const uint16_t MORELLO_DIM  = 0xF6BB;  // #F7D7DF Soft Morello tint for active badges
const uint16_t TEAL         = MORELLO;      // Accent alias
const uint16_t TEAL_BRIGHT  = MORELLO;      // Accent alias
const uint16_t TEAL_DIM     = MORELLO_DIM;  // Accent tint alias
const uint16_t C_WHITE      = 0xFFFF;  // Pure white
const uint16_t C_CREAM      = 0x40E4;  // Primary text mapped to Cacao #401E20
const uint16_t C_OK         = 0x1407;  // #15803D Forest Green
const uint16_t C_OK_DIM     = 0xDFFC;  // #DCFCE7 Soft Green tint
const uint16_t C_AMBER      = 0xB281;  // #B45309 Amber warning
const uint16_t C_AMBER_DIM  = 0xFF98;  // #FEF3C7 Soft Amber tint
const uint16_t C_RED        = 0xB8E3;  // #B91C1C Crimson red
const uint16_t C_RED_DIM    = 0xFF1C;  // #FEE2E2 Soft Red tint

// ---------- Helpers ----------
bool rfidOk() { return rfidVersion != 0x00 && rfidVersion != 0xFF; }
bool hxOk()   { return hxSeen && millis() - hxLastOk < 2000; }
bool wifiOk() { return WiFi.status() == WL_CONNECTED; }
String hex2(byte b) { char s[5]; sprintf(s, "0x%02X", b); return String(s); }

void beep(int ms) { digitalWrite(PIN_BUZZER, HIGH); delay(ms); digitalWrite(PIN_BUZZER, LOW); }

void blink(int pin) {
  for (int i = 0; i < 3; i++) { digitalWrite(pin, HIGH); delay(200); digitalWrite(pin, LOW); delay(200); }
}

void checkReader() {
  rfid.PCD_Init();
  delay(50);
  rfidVersion = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  Serial.printf("RC522 version %s -> %s\n", hex2(rfidVersion).c_str(), rfidOk() ? "OK" : "NOT FOUND");
}

void recordActivity() { lastActivityMs = millis(); }
void drawScreen(bool full = false);

void setNotice(const String &text, bool bad) { notice = text; noticeBad = bad; }

String speciesLabel(const std::string &s) {
  if (s == "cat") return "CAT";
  if (s == "dog") return "DOG";
  return "PET";
}

// ---------- HTTP ----------
// POSTs JSON to SERVER_URL + path with the device key. Returns the HTTP status, or a negative
// number when the request never got an answer (no Wi-Fi, server down, timeout).
int postJson(const char *path, JsonDocument &body, JsonDocument *reply) {
  if (!wifiOk()) return -100;
  String payload;
  serializeJson(body, payload);
  HTTPClient http;
  http.setConnectTimeout(HTTP_TIMEOUT_MS);
  http.setTimeout(HTTP_TIMEOUT_MS);
  if (!http.begin(String(SERVER_URL) + path)) return -101;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);
  int code = http.POST(payload);
  if (code > 0 && reply) {
    String text = http.getString();
    if (deserializeJson(*reply, text)) reply->clear();
  }
  http.end();
  Serial.printf("POST %s -> %d\n", path, code);
  return code;
}

String failReason(int code, JsonDocument &reply) {
  if (code == -100) return "no Wi-Fi";
  if (code < 0) return "server not reachable";
  if (code == 401) return "device key rejected";
  const char *err = reply["error"] | "";
  if (strlen(err)) return String(err).substring(0, 22);
  return "error " + String(code);
}

void sendHeartbeat() {
  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["fw_version"] = FW_VERSION;
  doc["ip"] = WiFi.localIP().toString();
  doc["rssi"] = WiFi.RSSI();
  JsonObject parts = doc["parts"].to<JsonObject>();
  parts["rfid"] = rfidOk();
  parts["hx711"] = hxOk();
  parts["tft"] = true;   // cannot be read back (SDO not connected); checked by eye in T01
  doc["state"] = stateName(m.state);
  postJson("/api/device/heartbeat", doc, nullptr);
}

// Returns false when the post got no answer, so the caller can back off.
bool sendLive() {
  JsonDocument doc;
  doc["device_id"] = DEVICE_ID;
  doc["weight_kg"] = roundf(m.weightKg * 1000.0f) / 1000.0f;
  doc["stable"] = m.state == State::STABLE;
  doc["stable_count"] = m.window.count();
  doc["state"] = stateName(m.state);
  if (m.petId) doc["pet_id"] = m.petId; else doc["pet_id"] = nullptr;
  return postJson("/api/device/live", doc, nullptr) > 0;
}

void exitActiveTag(const char *reason = nullptr) {
  if (m.state == State::SAVING) return;
  Serial.printf("Exit tag session (%s): pet=%d uid=%s\n",
                reason ? reason : "inactivity", (int)m.petId, lastUid.c_str());
  m.onInactivityTimeout();
  lastUid = "";
  savedVisit = 0;
  setNotice("", false);
  recordActivity();
  beep(40);
  if (wifiOk()) {
    sendLive();
  }
  drawScreen(true);
}

void lookupTag(const String &uid) {
  recordActivity();
  m.onScanSent();
  if (m.state != State::LOOKUP) return;   // ignored while a save is in progress
  setNotice("", false);
  savedVisit = 0;
  drawScreen(true);

  JsonDocument doc, reply;
  doc["device_id"] = DEVICE_ID;
  doc["uid"] = uid;
  int code = postJson("/api/device/scan", doc, &reply);

  recordActivity();
  if (code == 200) {
    m.onScanFound(reply["pet_id"] | 0, reply["visit_id"] | 0, reply["name"] | "?", reply["species"] | "other");
    beep(80);
  } else {
    // Unknown tag or no answer: the previous pet and any unsaved weight are dropped (T03).
    m.onScanUnknown();
    if (code == 404) {
      String tagStr = uid.length() > 14 ? uid.substring(0, 11) + "..." : uid;
      setNotice("Unknown tag " + tagStr + " - Register", true);
    }
    else setNotice("Lookup failed: " + failReason(code, reply), true);
    beep(400);
  }
  drawScreen(true);
}

void saveMeasurement() {
  recordActivity();
  drawScreen(true);   // SAVING
  JsonDocument doc, reply;
  doc["measurement_id"] = m.measurementId.c_str();
  doc["pet_id"] = m.petId;
  doc["visit_id"] = m.visitId;
  doc["device_id"] = DEVICE_ID;
  doc["weight_kg"] = roundf(m.weightKg * 1000.0f) / 1000.0f;
  doc["tare_mode"] = tareModeName(m.tareMode);
  int code = postJson("/api/measurements", doc, &reply);

  recordActivity();
  // The TFT may show Saved only after a 2xx (docs/api.md, T08).
  if (code >= 200 && code < 300) {
    m.onSaveOk();
    savedVisit = m.visitId;
    setNotice("", false);
    beep(80); delay(80); beep(80);
  } else {
    m.onSaveFail();
    setNotice("Not saved: " + failReason(code, reply), true);
    beep(600);
  }
  Serial.printf("Measurement %s -> %d\n", m.measurementId.c_str(), code);
  drawScreen(true);
}

// ---------- TFT ----------
// Ear-notch mark (web/public/brand/mark.svg): a square with two triangle ears and a slot.
void drawMark(int x, int y, int s, uint16_t fg, uint16_t bg) {
  // viewBox 24: body from y 7 to 22, ears from (3,2) and (21,2)
  gfx->fillRoundRect(x + 3 * s, y + 7 * s, 18 * s, 15 * s, 4 * s, fg);
  gfx->fillRect(x + 3 * s, y + 7 * s, 18 * s, 4 * s, fg);
  gfx->fillTriangle(x + 3 * s, y + 2 * s, x + 3 * s, y + 7 * s, x + 9 * s, y + 7 * s, fg);
  gfx->fillTriangle(x + 21 * s, y + 2 * s, x + 21 * s, y + 7 * s, x + 15 * s, y + 7 * s, fg);
  gfx->fillRoundRect(x + 7 * s, y + 15 * s, 10 * s, 2 * s, s, bg);
}

// Paw-pad stability glyph: 4 toes fill as samples settle (count / 2), the main pad fills when stable.
void drawPaw(int cx, int cy, int count, bool stable) {
  const int toes[4][2] = { { -16, -10 }, { -6, -16 }, { 6, -16 }, { 16, -10 } };
  int filled = count / 2;
  for (int i = 0; i < 4; i++) {
    int x = cx + toes[i][0], y = cy + toes[i][1];
    uint16_t fillCol = i < filled ? (stable ? C_OK : MORELLO) : C_PANEL;
    uint16_t lineCol = stable ? C_OK : (i < filled ? MORELLO : C_BORDER);
    gfx->fillCircle(x, y, 4, fillCol);
    gfx->drawCircle(x, y, 4, lineCol);
  }
  uint16_t mainFill = stable ? C_OK : (count > 0 ? MORELLO : C_PANEL);
  uint16_t mainLine = stable ? C_OK : (count > 0 ? MORELLO : C_BORDER);
  gfx->fillEllipse(cx, cy + 8, 12, 9, mainFill);
  gfx->drawEllipse(cx, cy + 8, 12, 9, mainLine);
}

// Stability progress pips: 8 circular pips in the scale card showing samples settling 1..8
void drawDial(int count, bool stable) {
  for (int i = 0; i < 8; i++) {
    int px = 62 + i * 26;
    int py = 200;
    bool lit = i < count;
    uint16_t col = lit ? (stable ? C_OK : MORELLO) : C_PANEL;
    uint16_t borderCol = lit ? (stable ? C_OK : MORELLO) : C_BORDER;
    gfx->fillCircle(px, py, 4, col);
    gfx->drawCircle(px, py, 4, borderCol);
  }
}

void printPadded(int x, int y, int size, uint16_t color, uint16_t bg, String text, unsigned int width) {
  while (text.length() < width) text += ' ';   // overwrite old text cleanly
  gfx->setTextSize(size);
  gfx->setTextColor(color, bg);
  gfx->setCursor(x, y);
  gfx->print(text);
}

void drawScreen(bool full) {
  static State lastState = State::BOOT_CHECK;
  static int32_t lastPet = -1;
  static int lastCount = -1;
  static bool lastWifi = false;
  static String lastNotice = "";
  if (m.state != lastState || m.petId != lastPet) full = true;
  lastState = m.state;
  lastPet = m.petId;

  bool curWifi = wifiOk();
  bool onPet = m.petId != 0;
  bool isStable = m.state == State::STABLE;
  bool weighing = m.weighingState();
  int count = weighing ? m.window.count() : (isStable || m.state == State::SAVED ? 8 : 0);

  // ---------- Full Shell Redraw ----------
  if (full) {
    gfx->fillScreen(C_BG);

    // Header bar (y: 0..38)
    gfx->fillRect(0, 0, 480, 38, C_CARD);
    gfx->drawFastHLine(0, 38, 480, MORELLO);
    drawMark(10, 7, 1, MORELLO, C_CARD);
    printPadded(42, 11, 2, C_INK, C_CARD, "PetVerse Intake", 15);
    // Circuit tech accent line
    gfx->drawLine(232, 20, 340, 20, MORELLO);
    gfx->fillCircle(345, 20, 3, MORELLO);

    // ---------- Row 1: Patient Card (Horizontal across top, y: 44..118) ----------
    gfx->fillRoundRect(8, 44, 464, 74, 6, C_CARD);
    gfx->drawRoundRect(8, 44, 464, 74, 6, C_BORDER);
    gfx->fillRoundRect(16, 48, 54, 14, 3, C_PANEL);
    printPadded(19, 51, 1, C_MUTED, C_PANEL, "PATIENT", 7);

    if (onPet) {
      // Pet Avatar Box with mark
      gfx->fillRoundRect(16, 66, 44, 44, 6, MORELLO);
      drawMark(22, 72, 1, C_CARD, MORELLO);

      String name = String(m.petName.c_str());
      if (name.length() > 10) name = name.substring(0, 10);
      printPadded(68, 68, 2, C_INK, C_CARD, name, 10);

      // Species pill next to name
      int speciesX = 68 + (int)name.length() * 12 + 10;
      if (speciesX < 190) speciesX = 190;
      gfx->fillRoundRect(speciesX, 68, 44, 18, 4, MORELLO_DIM);
      gfx->drawRoundRect(speciesX, 68, 44, 18, 4, MORELLO);
      printPadded(speciesX + 5, 73, 1, MORELLO, MORELLO_DIM, speciesLabel(m.species), 3);

      // Row of details
      printPadded(68, 95, 1, C_MUTED, C_CARD, "ID: #" + String(m.petId), 8);
      printPadded(140, 95, 1, C_MUTED, C_CARD, "VISIT: #" + String(m.visitId), 10);
      printPadded(225, 95, 1, C_MUTED, C_CARD, "UID: " + (lastUid.length() ? lastUid : "-"), 16);

      // Tare mode pill at right
      bool isCarrier = m.tareMode == TareMode::CARRIER;
      gfx->fillRoundRect(352, 68, 110, 24, 4, isCarrier ? C_AMBER_DIM : MORELLO_DIM);
      gfx->drawRoundRect(352, 68, 110, 24, 4, isCarrier ? C_AMBER : MORELLO);
      printPadded(358, 76, 1, isCarrier ? C_AMBER : MORELLO, isCarrier ? C_AMBER_DIM : MORELLO_DIM,
                  isCarrier ? "CARRIER TARE" : "NORMAL TARE ", 12);
    } else {
      // Empty patient box
      gfx->fillRoundRect(16, 66, 44, 44, 6, C_PANEL);
      gfx->drawRoundRect(16, 66, 44, 44, 6, C_BORDER);
      drawMark(22, 72, 1, C_MUTED, C_PANEL);

      printPadded(68, 68, 2, C_INK, C_CARD, "NO PATIENT SCANNED", 19);
      printPadded(68, 94, 1, C_MUTED, C_CARD, "Tap RFID collar tag on reader to check in", 42);

      gfx->fillRoundRect(352, 68, 110, 24, 4, rfidOk() ? C_OK_DIM : C_RED_DIM);
      gfx->drawRoundRect(352, 68, 110, 24, 4, rfidOk() ? C_OK : C_RED);
      printPadded(358, 76, 1, rfidOk() ? C_OK : C_RED, rfidOk() ? C_OK_DIM : C_RED_DIM,
                  rfidOk() ? "SCANNER READY" : "SCANNER ERROR", 13);
    }

    // ---------- Row 2: Scale Card (Left, y: 124..258) ----------
    gfx->fillRoundRect(8, 124, 304, 134, 6, C_CARD);
    gfx->drawRoundRect(8, 124, 304, 134, 6, C_BORDER);
    gfx->fillRoundRect(16, 130, 84, 14, 3, C_PANEL);
    printPadded(19, 133, 1, C_MUTED, C_PANEL, "SCALE READOUT", 13);

    // ---------- Row 2: Status & Paw Card (Right, y: 124..258) ----------
    gfx->fillRoundRect(318, 124, 154, 134, 6, C_CARD);
    gfx->drawRoundRect(318, 124, 154, 134, 6, C_BORDER);
    gfx->fillRoundRect(326, 130, 52, 14, 3, C_PANEL);
    printPadded(329, 133, 1, C_MUTED, C_PANEL, "STATUS", 6);

    // Sensor mini tiles container at bottom of status card
    gfx->fillRoundRect(326, 216, 138, 34, 4, C_PANEL);
    printPadded(332, 222, 1, C_MUTED, C_PANEL, "RFID", 4);
    printPadded(332, 234, 1, rfidOk() ? C_OK : C_RED, C_PANEL, rfidOk() ? "OK" : "ERR", 3);
    printPadded(396, 222, 1, C_MUTED, C_PANEL, "HX711", 5);
    printPadded(396, 234, 1, hxOk() ? C_OK : C_RED, C_PANEL, hxOk() ? "OK" : "ERR", 3);
  }

  // ---------- Header Wi-Fi Pill (updates on change or full) ----------
  if (full || curWifi != lastWifi) {
    lastWifi = curWifi;
    gfx->fillRoundRect(366, 6, 104, 26, 13, curWifi ? C_OK_DIM : C_AMBER_DIM);
    gfx->drawRoundRect(366, 6, 104, 26, 13, curWifi ? C_OK : C_AMBER);
    gfx->fillCircle(378, 19, 3, curWifi ? C_OK : C_AMBER);
    printPadded(388, 15, 1, curWifi ? C_OK : C_AMBER, curWifi ? C_OK_DIM : C_AMBER_DIM, curWifi ? "ONLINE " : "OFFLINE", 7);
  }

  // ---------- Row 2 Scale Card: Pips & Weight ----------
  drawDial(count, isStable);

  float shown = onPet ? m.weightKg : currentKg;
  if (m.state == State::WEIGHING || m.state == State::PET_SHOWN) shown = currentKg;
  if (!onPet && m.state != State::READY) shown = 0.0f;

  uint16_t weightCol = (isStable || m.state == State::SAVED) ? C_OK : (m.state == State::WEIGHING ? C_INK : C_MUTED);
  String w = String(shown, 2);
  while (w.length() < 5) w = " " + w;
  printPadded(32, 154, 5, weightCol, C_CARD, w, 5);
  printPadded(200, 174, 2, C_MUTED, C_CARD, "KG", 2);

  // Stability banner under scale readout
  if (isStable) {
    gfx->fillRoundRect(16, 216, 288, 34, 4, C_OK_DIM);
    gfx->drawRoundRect(16, 216, 288, 34, 4, C_OK);
    gfx->fillCircle(30, 233, 4, C_OK);
    printPadded(42, 226, 2, C_OK, C_OK_DIM, "STEADY - READY TO SAVE", 22);
  } else if (m.state == State::WEIGHING) {
    gfx->fillRoundRect(16, 216, 288, 34, 4, C_AMBER_DIM);
    gfx->drawRoundRect(16, 216, 288, 34, 4, C_AMBER);
    gfx->fillCircle(30, 233, 4, C_AMBER);
    printPadded(42, 226, 2, C_AMBER, C_AMBER_DIM, "SETTLING (" + String(count) + "/8 SAMPLES)", 22);
  } else if (m.state == State::PET_SHOWN) {
    gfx->fillRoundRect(16, 216, 288, 34, 4, MORELLO_DIM);
    gfx->drawRoundRect(16, 216, 288, 34, 4, MORELLO);
    gfx->fillCircle(30, 233, 4, MORELLO);
    printPadded(42, 226, 2, MORELLO, MORELLO_DIM, "PLACE PET ON SCALE    ", 22);
  } else if (m.state == State::SAVING) {
    gfx->fillRoundRect(16, 216, 288, 34, 4, MORELLO_DIM);
    gfx->drawRoundRect(16, 216, 288, 34, 4, MORELLO);
    printPadded(42, 226, 2, MORELLO, MORELLO_DIM, "SAVING TO SERVER...   ", 22);
  } else if (m.state == State::SAVED) {
    gfx->fillRoundRect(16, 216, 288, 34, 4, C_OK_DIM);
    gfx->drawRoundRect(16, 216, 288, 34, 4, C_OK);
    printPadded(42, 226, 2, C_OK, C_OK_DIM, "SAVED TO VISIT RECORD ", 22);
  } else if (m.state == State::FAILED) {
    gfx->fillRoundRect(16, 216, 288, 34, 4, C_RED_DIM);
    gfx->drawRoundRect(16, 216, 288, 34, 4, C_RED);
    printPadded(42, 226, 2, C_RED, C_RED_DIM, "SAVE FAILED - RETRY   ", 22);
  } else {
    gfx->fillRoundRect(16, 216, 288, 34, 4, C_PANEL);
    gfx->drawRoundRect(16, 216, 288, 34, 4, C_BORDER);
    printPadded(42, 226, 2, C_MUTED, C_PANEL, "SCALE TARE ZEROED     ", 22);
  }

  // ---------- Row 2 Status Card: Paw Glyph & Counter ----------
  drawPaw(395, 168, count, isStable);
  printPadded(350, 196, 1, isStable ? C_OK : (count > 0 ? MORELLO : C_MUTED), C_CARD, "Steady: " + String(count) + "/8", 12);

  // ---------- Row 3 Bottom Toolbar / Action Buttons (y: 264..314) ----------
  if (notice.length()) {
    uint16_t bBg = noticeBad ? C_RED_DIM : C_AMBER_DIM;
    uint16_t bFg = noticeBad ? C_RED : C_AMBER;
    gfx->fillRoundRect(8, 264, 464, 50, 6, bBg);
    gfx->drawRoundRect(8, 264, 464, 50, 6, bFg);
    gfx->fillCircle(24, 289, 7, bFg);
    printPadded(22, 284, 1, bBg, bFg, "!", 1);
    printPadded(38, 281, 2, bFg, bBg, notice.substring(0, 34), 34);
    lastNotice = notice;
  } else {
    if (lastNotice.length()) { full = true; lastNotice = ""; } // clean alert banner
    // Button 1: Left (Tare)
    gfx->fillRoundRect(8, 264, 126, 50, 6, C_PANEL);
    gfx->drawRoundRect(8, 264, 126, 50, 6, C_BORDER);
    printPadded(18, 272, 2, C_INK, C_PANEL, "HOLD: TARE", 10);
    printPadded(20, 294, 1, C_MUTED, C_PANEL, "2s carrier tare", 15);

    // Button 2: Center Primary Action
    uint16_t btnBg = C_CARD, btnBorder = C_BORDER, btnFg = C_MUTED;
    String btnText = "SCALE IDLE";
    if (m.state == State::STABLE) {
      btnBg = C_OK_DIM; btnBorder = C_OK; btnFg = C_OK; btnText = "PRESS TO SAVE";
    } else if (m.state == State::SAVED) {
      btnBg = C_OK_DIM; btnBorder = C_OK; btnFg = C_OK; btnText = "SAVED - RESET";
    } else if (m.state == State::FAILED) {
      btnBg = C_RED_DIM; btnBorder = C_RED; btnFg = C_RED; btnText = "PRESS TO RETRY";
    } else if (m.state == State::WEIGHING) {
      btnBg = C_AMBER_DIM; btnBorder = C_AMBER; btnFg = C_AMBER; btnText = "WEIGHING PET...";
    } else if (m.state == State::PET_SHOWN) {
      btnBg = MORELLO_DIM; btnBorder = MORELLO; btnFg = MORELLO; btnText = "ADD PET TO SCALE";
    } else if (m.state == State::READY) {
      btnBg = C_CARD; btnBorder = MORELLO; btnFg = MORELLO; btnText = "TAP RFID TO START";
    }
    gfx->fillRoundRect(140, 264, 242, 50, 6, btnBg);
    gfx->drawRoundRect(140, 264, 242, 50, 6, btnBorder);
    printPadded(156, 280, 2, btnFg, btnBg, btnText, 17);

    // Button 3: Right (Device ID)
    gfx->fillRoundRect(388, 264, 84, 50, 6, C_CARD);
    gfx->drawRoundRect(388, 264, 84, 50, 6, C_BORDER);
    printPadded(402, 272, 1, C_MUTED, C_CARD, "STATION", 7);
    printPadded(402, 288, 2, C_INK, C_CARD, "PV-01", 5);
  }
}

void drawBootCheck() {
  gfx->fillScreen(C_BG);

  // Header bar
  gfx->fillRect(0, 0, 480, 40, C_CARD);
  gfx->drawFastHLine(0, 40, 480, MORELLO);
  drawMark(10, 8, 1, MORELLO, C_CARD);
  printPadded(44, 12, 2, C_INK, C_CARD, "PetVerse Intake", 15);
  printPadded(340, 16, 1, C_MUTED, C_CARD, FW_VERSION, 12);

  // Diagnostic Card Panel
  gfx->fillRoundRect(24, 54, 432, 246, 8, C_CARD);
  gfx->drawRoundRect(24, 54, 432, 246, 8, C_BORDER);

  printPadded(44, 70, 2, C_INK, C_CARD, "Hardware Self-Test", 20);
  gfx->drawFastHLine(44, 96, 392, C_BORDER);

  // Tag reader row
  printPadded(44, 114, 2, C_MUTED, C_CARD, "RFID Reader", 14);
  gfx->fillRoundRect(310, 110, 110, 24, 4, rfidOk() ? C_OK_DIM : C_RED_DIM);
  gfx->drawRoundRect(310, 110, 110, 24, 4, rfidOk() ? C_OK : C_RED);
  printPadded(324, 115, 1, rfidOk() ? C_OK : C_RED, rfidOk() ? C_OK_DIM : C_RED_DIM,
              rfidOk() ? "OK " + hex2(rfidVersion) : "NOT FOUND", 10);

  // Scale row
  printPadded(44, 146, 2, C_MUTED, C_CARD, "HX711 Scale", 14);
  gfx->fillRoundRect(310, 142, 110, 24, 4, hxSeen ? C_OK_DIM : C_RED_DIM);
  gfx->drawRoundRect(310, 142, 110, 24, 4, hxSeen ? C_OK : C_RED);
  printPadded(330, 147, 1, hxSeen ? C_OK : C_RED, hxSeen ? C_OK_DIM : C_RED_DIM,
              hxSeen ? "READY" : "NO SENSOR", 10);

  // Wi-Fi row
  printPadded(44, 178, 2, C_MUTED, C_CARD, "Wi-Fi Link", 14);
  gfx->fillRoundRect(310, 174, 110, 24, 4, wifiOk() ? C_OK_DIM : C_AMBER_DIM);
  gfx->drawRoundRect(310, 174, 110, 24, 4, wifiOk() ? C_OK : C_AMBER);
  printPadded(320, 179, 1, wifiOk() ? C_OK : C_AMBER, wifiOk() ? C_OK_DIM : C_AMBER_DIM,
              wifiOk() ? "CONNECTED" : "CONNECTING", 10);

  // Server row
  printPadded(44, 210, 2, C_MUTED, C_CARD, "Server API", 14);
  printPadded(220, 214, 1, C_MUTED, C_CARD, String(SERVER_URL).substring(0, 26), 26);

  // Boot row
  printPadded(44, 242, 2, C_MUTED, C_CARD, "Boot Count", 14);
  printPadded(320, 244, 2, MORELLO, C_CARD, "#" + String(bootCount), 6);
}

// ---------- Inputs ----------
void readScale() {
  if (!scale.is_ready()) return;
  long raw = scale.read();
  currentKg = (raw - scale.get_offset()) / scale.get_scale();
  hxSeen = true; hxLastOk = millis();
  if (fabs(currentKg - lastActiveKg) >= 0.05f) {
    lastActiveKg = currentKg;
    recordActivity();
  }
  m.onSample(currentKg);

  // Auto-save: as soon as status is ready to save (STABLE), automatically save the measurement
  if (m.state == State::STABLE && m.petId > 0 && m.visitId > 0) {
    if (m.onConfirm(DEVICE_ID, bootCount)) {
      saveMeasurement();
    }
  }
}

void readTag() {
  if (!rfidOk() || !rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  recordActivity();
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) { if (rfid.uid.uidByte[i] < 0x10) uid += "0"; uid += String(rfid.uid.uidByte[i], HEX); }
  uid.toUpperCase();
  rfid.PICC_HaltA();
  lastUid = uid;
  Serial.println("Tag " + uid);
  lookupTag(uid);
}

void tare() {
  recordActivity();
  lastActiveKg = 0.0f;
  scale.tare(20);
  m.onTareHold();
  beep(80);
  Serial.printf("Tared (%s)\n", tareModeName(m.tareMode));
}

void shortPress() {
  recordActivity();
  setNotice("", false);
  if (m.onConfirm(DEVICE_ID, bootCount)) { saveMeasurement(); return; }
  // Fallback override: if an unsteady cat is on the scale, manual press captures current average
  if (m.forceStable()) {
    if (m.onConfirm(DEVICE_ID, bootCount)) { saveMeasurement(); return; }
  }
  if (m.state == State::SAVED || m.state == State::READY) { exitActiveTag("manual exit"); return; }
  if (m.state == State::PET_SHOWN) setNotice("Place pet on scale", false);
}

void readButton() {
  static bool wasDown = false;
  static unsigned long downAt = 0;
  static bool held = false;
  bool down = digitalRead(PIN_BUTTON) == LOW;
  if (down) recordActivity();
  if (down && !wasDown) { downAt = millis(); held = false; }
  if (down && !held && millis() - downAt >= HOLD_MS) { held = true; tare(); }
  if (!down && wasDown && !held && millis() - downAt > 30) shortPress();   // 30 ms debounce
  wasDown = down;
}

void readSerial() {
  if (!Serial.available()) return;
  recordActivity();
  String line = Serial.readStringUntil('\n');
  line.trim();
  if (line == "tare") { tare(); return; }
  if (line.startsWith("cal ")) {
    float known = line.substring(4).toFloat();
    if (known <= 0) { Serial.println("Usage: cal 1.000  (known weight in kg, platform tared first)"); return; }
    double raw = scale.get_value(20);
    float factor = raw / known;
    scale.set_scale(factor);
    prefs.putFloat("factor", factor);
    Serial.printf("Calibrated with %.3f kg. New factor %.2f (saved)\n", known, factor);
    return;
  }
  if (line == "status") {
    Serial.printf("state %s pet %d visit %d weight %.3f count %d tare %s id %s boot %u factor %.2f\n",
                  stateName(m.state), (int)m.petId, (int)m.visitId, m.weightKg, m.window.count(),
                  tareModeName(m.tareMode), m.measurementId.c_str(), (unsigned)bootCount, scale.get_scale());
    return;
  }
  Serial.println("Commands: tare | cal <kg> | status");
}

void updateLeds() {
  digitalWrite(PIN_GREEN, m.state == State::SAVED);
  digitalWrite(PIN_RED, m.state == State::FAILED || noticeBad);
  digitalWrite(PIN_BLUE, wifiOk());
}

// ---------- Setup / loop ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_GREEN, OUTPUT); pinMode(PIN_RED, OUTPUT); pinMode(PIN_BLUE, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT); pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_TFT_CS, OUTPUT); digitalWrite(PIN_TFT_CS, HIGH);     // both SPI parts deselected
  pinMode(PIN_RC522_SS, OUTPUT); digitalWrite(PIN_RC522_SS, HIGH);

  // bootCount makes every measurement id unique across restarts (T10).
  prefs.begin("petverse", false);
  bootCount = prefs.getUInt("boot", 0) + 1;
  prefs.putUInt("boot", bootCount);
  Serial.printf("PetVerse %s boot %u\n", FW_VERSION, (unsigned)bootCount);

  SPI.begin(PIN_SCK, PIN_MISO, PIN_MOSI);
  gfx->begin(20000000);
  checkReader();

  // Calibration factor is kept in Preferences (shared with petverse_check); the zero is taken at boot,
  // so start with the platform empty.
  scale.begin(PIN_HX_DT, PIN_HX_SCK);
  scale.set_scale(prefs.getFloat("factor", 100000.0));
  if (scale.wait_ready_timeout(1000)) { scale.tare(20); hxSeen = true; hxLastOk = millis(); }
  Serial.printf("HX711 %s, factor %.2f\n", hxSeen ? "OK" : "NOT RESPONDING", scale.get_scale());

  drawBootCheck();
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  for (int i = 0; i < 60 && !wifiOk(); i++) { delay(250); Serial.print("."); }
  Serial.println(wifiOk() ? "\nWi-Fi OK " + WiFi.localIP().toString() : String("\nWi-Fi not connected, will keep trying"));
  drawBootCheck();
  delay(1500);

  m.onBootOk();
  updateLeds();
  beep(80);
  recordActivity();
  lastActiveKg = 0.0f;
  if (wifiOk()) sendHeartbeat();
  drawScreen(true);
}

void loop() {
  static unsigned long lastTry = 0, lastBeat = 0, lastLive = 0, liveHoldUntil = 0, lastDraw = 0;
  unsigned long now = millis();

  if (!wifiOk() && now - lastTry > 10000) { lastTry = now; WiFi.reconnect(); }

  readScale();
  readTag();
  readButton();
  readSerial();

  // Exit active tag session after inactivity
  bool hasActiveSession = (m.petId != 0 || m.state == State::PET_SHOWN || m.state == State::WEIGHING ||
                           m.state == State::STABLE || m.state == State::SAVED || m.state == State::FAILED);
  unsigned long activeTimeout = (m.state == State::SAVED) ? SAVED_TIMEOUT_MS : INACTIVITY_TIMEOUT_MS;
  if (hasActiveSession && m.state != State::SAVING && (now - lastActivityMs >= activeTimeout)) {
    exitActiveTag("inactivity timeout");
  } else if (m.state == State::READY && (lastUid.length() > 0 || notice.length() > 0) && (now - lastActivityMs >= INACTIVITY_TIMEOUT_MS)) {
    lastUid = "";
    setNotice("", false);
    drawScreen(true);
  }

  if (wifiOk() && now - lastBeat >= HEARTBEAT_MS) { lastBeat = now; sendHeartbeat(); }

  if (m.weighingState() && wifiOk() && now - lastLive >= LIVE_MS && now >= liveHoldUntil) {
    lastLive = now;
    if (!sendLive()) liveHoldUntil = millis() + LIVE_BACKOFF_MS;
  }

  updateLeds();
  if (now - lastDraw >= DRAW_MS) { lastDraw = now; drawScreen(false); }
}
