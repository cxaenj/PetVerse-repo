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
String lastUid = "";
String notice = "";          // overrides the status line until the next scan or press (unknown tag, errors)
bool noticeBad = false;
int savedVisit = 0;

// Colours (RGB565), same palette as the parts check
const uint16_t TEAL = 0x0BAD, C_WHITE = 0xFFFF, C_BLACK = 0x0000, C_RED = 0xF800, C_OK = 0x0400,
               C_GREY = 0x8410, C_LIGHT = 0xEF7D, C_AMBER = 0xFD20;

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

void setNotice(const String &text, bool bad) { notice = text; noticeBad = bad; }

String speciesLabel(const std::string &s) {
  if (s == "cat") return "Cat";
  if (s == "dog") return "Dog";
  return "Other";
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

void lookupTag(const String &uid) {
  m.onScanSent();
  if (m.state != State::LOOKUP) return;   // ignored while a save is in progress
  setNotice("", false);
  savedVisit = 0;
  drawScreen(true);

  JsonDocument doc, reply;
  doc["device_id"] = DEVICE_ID;
  doc["uid"] = uid;
  int code = postJson("/api/device/scan", doc, &reply);

  if (code == 200) {
    m.onScanFound(reply["pet_id"] | 0, reply["visit_id"] | 0, reply["name"] | "?", reply["species"] | "other");
    beep(80);
  } else {
    // Unknown tag or no answer: the previous pet and any unsaved weight are dropped (T03).
    m.onScanUnknown();
    if (code == 404) setNotice("Unknown tag " + uid, true);
    else setNotice("Lookup failed: " + failReason(code, reply), true);
    beep(400);
  }
  drawScreen(true);
}

void saveMeasurement() {
  drawScreen(true);   // SAVING
  JsonDocument doc, reply;
  doc["measurement_id"] = m.measurementId.c_str();
  doc["pet_id"] = m.petId;
  doc["visit_id"] = m.visitId;
  doc["device_id"] = DEVICE_ID;
  doc["weight_kg"] = roundf(m.weightKg * 1000.0f) / 1000.0f;
  doc["tare_mode"] = tareModeName(m.tareMode);
  int code = postJson("/api/measurements", doc, &reply);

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
  const int toes[4][2] = { { -28, -6 }, { -11, -24 }, { 11, -24 }, { 28, -6 } };
  int filled = count / 2;
  for (int i = 0; i < 4; i++) {
    int x = cx + toes[i][0], y = cy + toes[i][1];
    gfx->fillCircle(x, y, 9, i < filled ? TEAL : C_WHITE);
    gfx->drawCircle(x, y, 9, TEAL);
  }
  gfx->fillEllipse(cx, cy + 20, 24, 17, stable ? TEAL : C_WHITE);
  gfx->drawEllipse(cx, cy + 20, 24, 17, TEAL);
}

void printPadded(int x, int y, int size, uint16_t color, uint16_t bg, String text, unsigned int width) {
  while (text.length() < width) text += ' ';   // overwrite old text
  gfx->setTextSize(size);
  gfx->setTextColor(color, bg);
  gfx->setCursor(x, y);
  gfx->print(text);
}

String statusText(uint16_t &color) {
  color = C_BLACK;
  if (notice.length()) { color = noticeBad ? C_RED : C_BLACK; return notice; }
  switch (m.state) {
    case State::BOOT_CHECK: return "Checking parts...";
    case State::READY:
      if (!rfidOk()) { color = C_RED; return "Tag reader not found"; }
      if (!hxOk()) { color = C_RED; return "Scale not responding"; }
      if (!wifiOk()) { color = C_AMBER; return "Wi-Fi connecting..."; }
      return "Tap a pet tag to start";
    case State::LOOKUP: return "Looking up tag " + lastUid;
    case State::PET_SHOWN:
      return m.tareMode == TareMode::CARRIER ? "Carrier tared. Add the pet" : "Place the pet on the scale";
    case State::WEIGHING: return "Settling, " + String(m.window.count()) + " of 8 samples";
    case State::STABLE: color = C_OK; return "Steady. Press to save";
    case State::SAVING: return "Saving...";
    case State::SAVED: color = C_OK; return "Saved to visit " + String(savedVisit) + ". Press to finish";
    case State::FAILED: color = C_RED; return "Not saved. Press to retry";
  }
  return "";
}

void drawScreen(bool full) {
  static State lastState = State::BOOT_CHECK;
  static int32_t lastPet = -1;
  if (m.state != lastState || m.petId != lastPet) full = true;
  lastState = m.state;
  lastPet = m.petId;

  if (full) {
    gfx->fillScreen(C_WHITE);
    gfx->fillRect(0, 0, 480, 48, TEAL);
    drawMark(10, 6, 3 / 2 + 1, C_WHITE, TEAL);   // 2 px per unit: 48 px mark
    gfx->setTextSize(3); gfx->setTextColor(C_WHITE); gfx->setCursor(66, 13); gfx->print("PetVerse Intake");

    if (m.petId) {
      printPadded(12, 64, 4, C_BLACK, C_WHITE, String(m.petName.c_str()).substring(0, 19), 0);
      printPadded(12, 104, 2, C_GREY, C_WHITE, speciesLabel(m.species) + "  #" + String(m.petId) +
                  "  visit " + String(m.visitId), 0);
    } else {
      printPadded(12, 72, 2, C_GREY, C_WHITE, "No pet on the scale.", 0);
      printPadded(12, 96, 2, C_GREY, C_WHITE, "Tap a tag to start.", 0);
    }
  }

  // Header right: Wi-Fi
  printPadded(400, 18, 2, C_WHITE, TEAL, wifiOk() ? "Wi-Fi" : "     ", 5);

  // Large weight (frozen while saving, saved or failed)
  bool onPet = m.petId != 0;
  float shown = onPet ? m.weightKg : currentKg;
  if (m.state == State::WEIGHING || m.state == State::PET_SHOWN) shown = currentKg;
  if (!onPet && m.state != State::READY) shown = 0;
  String w = String(shown, 2) + " kg";
  printPadded(12, 140, 8, m.state == State::STABLE || m.state == State::SAVED ? TEAL : C_BLACK, C_WHITE, w, 9);
  printPadded(12, 214, 2, C_GREY, C_WHITE,
              onPet && m.tareMode == TareMode::CARRIER ? "Weighed in carrier" : "", 18);

  // Paw glyph
  if (onPet) {
    bool weighing = m.weighingState();
    int count = weighing ? m.window.count() : 8;
    drawPaw(420, 236, count, m.state != State::PET_SHOWN && m.state != State::WEIGHING);
  }

  // Status line
  uint16_t color;
  String s = statusText(color);
  gfx->drawFastHLine(0, 282, 480, C_LIGHT);
  printPadded(12, 296, 2, color, C_WHITE, s.substring(0, 38), 38);
}

void drawBootCheck() {
  gfx->fillScreen(C_WHITE);
  gfx->fillRect(0, 0, 480, 48, TEAL);
  drawMark(10, 6, 2, C_WHITE, TEAL);
  gfx->setTextSize(3); gfx->setTextColor(C_WHITE); gfx->setCursor(66, 13); gfx->print("PetVerse Intake");
  printPadded(12, 70, 2, C_BLACK, C_WHITE, "Checking parts  (" FW_VERSION ")", 0);
  printPadded(12, 110, 2, rfidOk() ? C_OK : C_RED, C_WHITE,
              String("Tag reader  ") + (rfidOk() ? "OK " : "NOT FOUND ") + hex2(rfidVersion), 0);
  printPadded(12, 140, 2, hxSeen ? C_OK : C_RED, C_WHITE, String("Scale       ") + (hxSeen ? "OK" : "NOT RESPONDING"), 0);
  printPadded(12, 170, 2, wifiOk() ? C_OK : C_AMBER, C_WHITE,
              String("Wi-Fi       ") + (wifiOk() ? WiFi.localIP().toString() : String("connecting...")), 0);
  printPadded(12, 200, 2, C_GREY, C_WHITE, String("Server      ") + SERVER_URL, 0);
  printPadded(12, 230, 2, C_GREY, C_WHITE, String("Boot        ") + bootCount, 0);
}

// ---------- Inputs ----------
void readScale() {
  if (!scale.is_ready()) return;
  long raw = scale.read();
  currentKg = (raw - scale.get_offset()) / scale.get_scale();
  hxSeen = true; hxLastOk = millis();
  m.onSample(currentKg);
}

void readTag() {
  if (!rfidOk() || !rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) { if (rfid.uid.uidByte[i] < 0x10) uid += "0"; uid += String(rfid.uid.uidByte[i], HEX); }
  uid.toUpperCase();
  rfid.PICC_HaltA();
  lastUid = uid;
  Serial.println("Tag " + uid);
  lookupTag(uid);
}

void tare() {
  scale.tare(20);
  m.onTareHold();
  beep(80);
  Serial.printf("Tared (%s)\n", tareModeName(m.tareMode));
}

void shortPress() {
  setNotice("", false);
  if (m.onConfirm(DEVICE_ID, bootCount)) { saveMeasurement(); return; }
  if (m.state == State::SAVED || m.state == State::READY) { m.onClear(); savedVisit = 0; drawScreen(true); return; }
  if (m.state == State::PET_SHOWN || m.state == State::WEIGHING) setNotice("Wait for a steady weight", false);
}

void readButton() {
  static bool wasDown = false;
  static unsigned long downAt = 0;
  static bool held = false;
  bool down = digitalRead(PIN_BUTTON) == LOW;
  if (down && !wasDown) { downAt = millis(); held = false; }
  if (down && !held && millis() - downAt >= HOLD_MS) { held = true; tare(); }
  if (!down && wasDown && !held && millis() - downAt > 30) shortPress();   // 30 ms debounce
  wasDown = down;
}

void readSerial() {
  if (!Serial.available()) return;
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

  if (wifiOk() && now - lastBeat >= HEARTBEAT_MS) { lastBeat = now; sendHeartbeat(); }

  if (m.weighingState() && wifiOk() && now - lastLive >= LIVE_MS && now >= liveHoldUntil) {
    lastLive = now;
    if (!sendLive()) liveHoldUntil = millis() + LIVE_BACKOFF_MS;
  }

  updateLeds();
  if (now - lastDraw >= DRAW_MS) { lastDraw = now; drawScreen(false); }
}
