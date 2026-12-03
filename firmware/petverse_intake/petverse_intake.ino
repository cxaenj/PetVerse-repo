/*
  PetVerse - Intake firmware (XPT2046 touchscreen)
  Tap a pet's tag, put the pet on the scale, wait for a steady weight, tap the big centre button.
  Centre button: SAVE (weight steady) -> RETRY (save failed, same reading) -> DONE (saved).
  The weight is saved to the pet's visit on the PetVerse web app (docs/api.md).

  Libraries (Arduino IDE > Library Manager), versions this was written against:
  - GFX Library for Arduino  by Moon On Our Nation  1.7.0
  - MFRC522                  by GithubCommunity     1.4.12
  - HX711                    by Bogdan Necula       0.6.6
  - ArduinoJson              by Benoit Blanchon     7.4.3
  Board: ESP32 Dev Module (esp32 core 3.3.12)

  Toolbar:  TARE (hold 2 s)  |  SAVE / RETRY / DONE (big centre)  |  CANCEL (end session, nothing saved)
  Physical button: short press = centre button, hold 2 s = tare.
  Serial (115200): tare | cal <kg> | status | touch | tcal <xmin> <xmax> <ymin> <ymax> <swap 0/1>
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
#include "brand_mark.h"     // MARK_CAT / MARK_DOG bitmaps (cat + dog puzzle logo)

#define FW_VERSION "intake-0.3.0"

// ---------- Pins ----------
#define PIN_SCK       18
#define PIN_MISO      19
#define PIN_MOSI      23
#define PIN_TFT_CS    27
#define PIN_TFT_DC    25
#define PIN_TFT_RST   26
#define PIN_TOUCH_CS   5
#define PIN_TOUCH_IRQ 34
#define PIN_RC522_SS  21
#define PIN_RC522_RST 22
#define PIN_HX_DT     32
#define PIN_HX_SCK    33
#define PIN_GREEN      4
#define PIN_RED       13
#define PIN_BLUE      14
#define PIN_BUZZER    16
#define PIN_BUTTON    17

// ---------- Touch calibration (defaults; change at runtime with "tcal", saved in flash) ----------
bool TOUCH_SWAP_XY = true;
int  TOUCH_X_MIN   = 300;
int  TOUCH_X_MAX   = 3800;
int  TOUCH_Y_MIN   = 280;
int  TOUCH_Y_MAX   = 3850;
const int TOUCH_Z_MIN = 350;   // pressure threshold

// ---------- Toolbar (row 3: y = 264..314) ----------
const int BTN_Y        = 264;
const int BTN_H        = 50;
const int BTN_TARE_X   = 8,   BTN_TARE_W   = 100;
const int BTN_ACT_X    = 116, BTN_ACT_W    = 248;   // big centre button
const int BTN_CANCEL_X = 372, BTN_CANCEL_W = 100;

// ---------- Limits ----------
const float MIN_PET_KG = 0.20f;    // below this the platform counts as empty
const float MAX_PET_KG = 15.0f;    // 20 kg load cell, tray included

// ---------- Timing ----------
const unsigned long HTTP_TIMEOUT_MS       = 5000;
const unsigned long HEARTBEAT_MS          = 10000;
const unsigned long LIVE_MS               = 500;
const unsigned long LIVE_BACKOFF_MS       = 5000;
const unsigned long HOLD_MS               = 2000;
const unsigned long DRAW_MS               = 250;
const unsigned long INACTIVITY_TIMEOUT_MS = 60000;   // never while a pet is standing on the scale
const unsigned long SAVED_TIMEOUT_MS      = 10000;
const unsigned long NOTICE_MS             = 3000;    // info notices clear themselves; error notices stay until tapped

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
float currentKg = 0;
float lastActiveKg = 0;
unsigned long lastActivityMs = 0;
String lastUid = "";
String notice = "";
bool noticeBad = false;
int savedVisit = 0;
bool touchDebug = false;
unsigned long noticeAt = 0;
String pendingId = "";     // measurement id of the reading being saved; RETRY reuses it
float  pendingKg = 0;      // weight of that reading; RETRY resends exactly this value

// Colours (RGB565) - PetVerse Light Mode Theme (Milk, Cacao, Morello)
const uint16_t C_BG         = 0xFF9B;  // #FFF0DC Warm Milk background
const uint16_t C_CARD       = 0xFFFF;  // #FFFFFF Crisp White card panel
const uint16_t C_BORDER     = 0xDE56;  // #DFCBB0 Soft Cacao-tinted border
const uint16_t C_PANEL      = 0xF739;  // #F5E4CD Warm cream surface for badges/tiles
const uint16_t C_DISABLED   = 0xEF7D;  // #EDEFF2 Cool neutral surface for inactive buttons
const uint16_t C_DIS_BORDER = 0xCE79;  // #CBD5E1 Neutral muted border
const uint16_t C_DIS_TEXT   = 0x8430;  // #828687 Neutral muted label
const uint16_t C_INK        = 0x40E4;  // #401E20 Deep Cacao text/headings
const uint16_t C_MUTED      = 0x7A8A;  // #785356 Muted Cacao secondary text
const uint16_t MORELLO      = 0xC8C9;  // #CA184D Signature Morello Cherry accent
const uint16_t MORELLO_DIM  = 0xF6BB;  // #F7D7DF Soft Morello tint for active badges
const uint16_t C_WHITE      = 0xFFFF;  // Pure white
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

void checkReader() {
  digitalWrite(PIN_TFT_CS, HIGH);
  digitalWrite(PIN_TOUCH_CS, HIGH);
  rfid.PCD_Init();
  delay(50);
  rfidVersion = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  Serial.printf("RC522 version %s -> %s\n", hex2(rfidVersion).c_str(), rfidOk() ? "OK" : "NOT FOUND");
}

void recordActivity() { lastActivityMs = millis(); }
void drawScreen(bool full = false);
void setNotice(const String &text, bool bad) { notice = text; noticeBad = bad; noticeAt = millis(); }

String speciesLabel(const std::string &s) {
  if (s == "cat") return "CAT";
  if (s == "dog") return "DOG";
  return "PET";
}

// ---------- Built-in XPT2046 SPI Touch Reader ----------
uint16_t xptTransfer16(uint8_t cmd) {
  SPI.transfer(cmd);
  uint8_t hi = SPI.transfer(0x00);
  uint8_t lo = SPI.transfer(0x00);
  return ((uint16_t)hi << 8 | lo) >> 3;
}

bool getTouchPoint(int &sx, int &sy) {
  if (digitalRead(PIN_TOUCH_IRQ) == HIGH) return false;   // no touch

  // Ensure TFT and RC522 are deselected while reading XPT2046 at 2 MHz
  digitalWrite(PIN_TFT_CS, HIGH);
  digitalWrite(PIN_RC522_SS, HIGH);

  SPI.beginTransaction(SPISettings(2000000, MSBFIRST, SPI_MODE0));
  digitalWrite(PIN_TOUCH_CS, LOW);

  int z1 = xptTransfer16(0xB1);
  int z2 = xptTransfer16(0xC1);
  int z  = z1 + 4095 - z2;
  if (z < TOUCH_Z_MIN) {
    digitalWrite(PIN_TOUCH_CS, HIGH);
    SPI.endTransaction();
    return false;
  }

  // Average 4 samples for stable coordinates
  long sumX = 0, sumY = 0;
  xptTransfer16(0xD1); // dummy throwaway read
  for (int i = 0; i < 4; i++) {
    sumX += xptTransfer16(0xD1);
    sumY += xptTransfer16(0x91);
  }
  xptTransfer16(0x90); // power down ADC, keep IRQ enabled

  digitalWrite(PIN_TOUCH_CS, HIGH);
  SPI.endTransaction();

  int rawX = sumX / 4;
  int rawY = sumY / 4;
  int rx = TOUCH_SWAP_XY ? rawY : rawX;
  int ry = TOUCH_SWAP_XY ? rawX : rawY;

  sx = constrain((int)map(rx, TOUCH_X_MIN, TOUCH_X_MAX, 0, 479), 0, 479);
  sy = constrain((int)map(ry, TOUCH_Y_MIN, TOUCH_Y_MAX, 0, 319), 0, 319);

  if (touchDebug) {
    Serial.printf("TOUCH raw=(%d,%d) z=%d -> screen=(%d,%d)\n", rawX, rawY, z, sx, sy);
  }
  return true;
}

bool inRect(int x, int y, int rx, int ry, int rw, int rh) {
  return x >= rx && x < (rx + rw) && y >= ry && y < (ry + rh);
}

// ---------- HTTP ----------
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
  parts["tft"] = true;
  doc["state"] = stateName(m.state);
  postJson("/api/device/heartbeat", doc, nullptr);
}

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
  pendingId = ""; pendingKg = 0;
  setNotice("", false);
  recordActivity();
  beep(40);
  if (wifiOk()) sendLive();
  drawScreen(true);
}

void lookupTag(const String &uid) {
  recordActivity();
  m.onScanSent();
  if (m.state != State::LOOKUP) return;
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
    m.onScanUnknown();
    if (code == 404) {
      String tagStr = uid.length() > 14 ? uid.substring(0, 11) + "..." : uid;
      setNotice("Unknown tag " + tagStr + " - Register", true);
    } else {
      setNotice("Lookup failed: " + failReason(code, reply), true);
    }
    beep(400);
  }
  drawScreen(true);
}

void saveMeasurement() {
  recordActivity();
  drawScreen(true);   // SAVING
  JsonDocument doc, reply;
  doc["measurement_id"] = pendingId.c_str();
  doc["pet_id"] = m.petId;
  doc["visit_id"] = m.visitId;
  doc["device_id"] = DEVICE_ID;
  doc["weight_kg"] = roundf(pendingKg * 1000.0f) / 1000.0f;
  doc["tare_mode"] = tareModeName(m.tareMode);
  int code = postJson("/api/measurements", doc, &reply);

  recordActivity();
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
  Serial.printf("Measurement %s %.3f kg -> %d\n", pendingId.c_str(), pendingKg, code);
  drawScreen(true);
}

// ---------- TFT Drawing ----------
void drawMark(int x, int y, uint16_t cat, uint16_t dog) {
  gfx->drawBitmap(x, y, MARK_CAT, MARK_W, MARK_H, cat);
  gfx->drawBitmap(x, y, MARK_DOG, MARK_W, MARK_H, dog);
}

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
  while (text.length() < width) text += ' ';
  gfx->setTextSize(size);
  gfx->setTextColor(color, bg);
  gfx->setCursor(x, y);
  gfx->print(text);
}

void drawTouchButton(int x, int y, int w, int h, uint16_t bg, uint16_t border, uint16_t fg, const char *label, const char *sub = nullptr, uint16_t subFg = 0) {
  gfx->fillRoundRect(x, y, w, h, 6, bg);
  gfx->drawRoundRect(x, y, w, h, 6, border);
  int labelW = strlen(label) * 12; // size 2 font is 12px wide per char
  int lx = x + (w - labelW) / 2;
  if (sub) {
    gfx->setTextSize(2);
    gfx->setTextColor(fg, bg);
    gfx->setCursor(lx, y + 8);
    gfx->print(label);

    int subW = strlen(sub) * 6;    // size 1 font is 6px wide per char
    int sx = x + (w - subW) / 2;
    gfx->setTextSize(1);
    gfx->setTextColor(subFg ? subFg : fg, bg);
    gfx->setCursor(sx, y + 31);
    gfx->print(sub);
  } else {
    gfx->setTextSize(2);
    gfx->setTextColor(fg, bg);
    gfx->setCursor(lx, y + 17);
    gfx->print(label);
  }
}

bool sessionActive() {
  return m.state == State::PET_SHOWN || m.state == State::WEIGHING || m.state == State::STABLE ||
         m.state == State::FAILED || m.state == State::SAVED;
}

void drawToolbar(bool tareHolding) {
  // TARE (left)
  if (tareHolding) drawTouchButton(BTN_TARE_X, BTN_Y, BTN_TARE_W, BTN_H, C_AMBER_DIM, C_AMBER, C_AMBER, "TARING", "Keep holding", C_AMBER);
  else             drawTouchButton(BTN_TARE_X, BTN_Y, BTN_TARE_W, BTN_H, C_PANEL, C_BORDER, C_INK, "TARE", "Hold 2s", C_MUTED);

  // Big centre button: SAVE -> RETRY -> DONE
  switch (m.state) {
    case State::STABLE:
      drawTouchButton(BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H, C_OK, C_OK, C_WHITE, "SAVE", "Weight is steady", C_WHITE); break;
    case State::FAILED:
      drawTouchButton(BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H, C_RED, C_RED, C_WHITE, "RETRY", "Resend same reading", C_WHITE); break;
    case State::SAVED:
      drawTouchButton(BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H, MORELLO, MORELLO, C_WHITE, "DONE", "Next patient", C_WHITE); break;
    case State::SAVING:
      drawTouchButton(BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H, MORELLO_DIM, MORELLO, MORELLO, "SAVING..."); break;
    case State::WEIGHING:
      drawTouchButton(BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H, C_DISABLED, C_DIS_BORDER, C_DIS_TEXT, "WAIT", "Weight not steady yet", C_DIS_TEXT); break;
    case State::PET_SHOWN:
      drawTouchButton(BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H, C_DISABLED, C_DIS_BORDER, C_DIS_TEXT, "SAVE", "Place pet on scale", C_DIS_TEXT); break;
    default:
      drawTouchButton(BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H, C_DISABLED, C_DIS_BORDER, C_DIS_TEXT, "SAVE", "Scan a tag first", C_DIS_TEXT); break;
  }

  // CANCEL (right): end the session without saving
  bool canCancel = sessionActive() && m.state != State::SAVED;
  if (canCancel) drawTouchButton(BTN_CANCEL_X, BTN_Y, BTN_CANCEL_W, BTN_H, MORELLO_DIM, MORELLO, MORELLO, "CANCEL", "No save", MORELLO);
  else           drawTouchButton(BTN_CANCEL_X, BTN_Y, BTN_CANCEL_W, BTN_H, C_DISABLED, C_DIS_BORDER, C_DIS_TEXT, "CANCEL");
}

void drawScreen(bool full) {
  static State lastState = State::BOOT_CHECK;
  static int32_t lastPet = -1;
  static bool lastWifi = false;
  static String lastNotice = "";
  static State lastToolbarState = State::BOOT_CHECK;
  static int32_t lastToolbarPet = -1;

  if (m.state != lastState || m.petId != lastPet) full = true;
  if (lastNotice.length() && !notice.length()) full = true; // clear alert banner cleanly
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

    // Header bar (y: 0..38) with relocated STATION PV-01 badge
    gfx->fillRect(0, 0, 480, 38, C_CARD);
    gfx->drawFastHLine(0, 38, 480, MORELLO);
    drawMark(8, 7, C_INK, C_MUTED);
    printPadded(46, 11, 2, C_INK, C_CARD, "PetVerse Intake", 15);

    // Station badge in header (x: 244..310) + circuit line to Wi-Fi pill
    String stId = String(DEVICE_ID).substring(0, 7);
    gfx->fillRoundRect(244, 4, 66, 30, 5, C_PANEL);
    gfx->drawRoundRect(244, 4, 66, 30, 5, C_BORDER);
    printPadded(256, 7, 1, C_MUTED, C_PANEL, "STATION", 7);
    int idX = 244 + (66 - (int)stId.length() * 6) / 2;
    if (idX < 248) idX = 248;
    gfx->setTextSize(1);
    gfx->setTextColor(C_INK, C_PANEL);
    gfx->setCursor(idX, 20);
    gfx->print(stId);
    gfx->drawLine(312, 19, 362, 19, MORELLO);

    // ---------- Row 1: Patient Card (y: 44..118) ----------
    gfx->fillRoundRect(8, 44, 464, 74, 6, C_CARD);
    gfx->drawRoundRect(8, 44, 464, 74, 6, C_BORDER);
    gfx->fillRoundRect(16, 48, 54, 14, 3, C_PANEL);
    printPadded(19, 51, 1, C_MUTED, C_PANEL, "PATIENT", 7);

    if (onPet) {
      gfx->fillRoundRect(16, 66, 44, 44, 6, MORELLO);
      drawMark(22, 76, C_CARD, MORELLO_DIM);

      String name = String(m.petName.c_str());
      if (name.length() > 10) name = name.substring(0, 10);
      printPadded(68, 68, 2, C_INK, C_CARD, name, 10);

      int speciesX = 68 + (int)name.length() * 12 + 10;
      if (speciesX < 190) speciesX = 190;
      gfx->fillRoundRect(speciesX, 68, 44, 18, 4, MORELLO_DIM);
      gfx->drawRoundRect(speciesX, 68, 44, 18, 4, MORELLO);
      printPadded(speciesX + 5, 73, 1, MORELLO, MORELLO_DIM, speciesLabel(m.species), 3);

      printPadded(68, 95, 1, C_MUTED, C_CARD, "ID: #" + String(m.petId), 8);
      printPadded(140, 95, 1, C_MUTED, C_CARD, "VISIT: #" + String(m.visitId), 10);
      printPadded(225, 95, 1, C_MUTED, C_CARD, "UID: " + (lastUid.length() ? lastUid : "-"), 16);

      bool isCarrier = m.tareMode == TareMode::CARRIER;
      gfx->fillRoundRect(352, 68, 110, 24, 4, isCarrier ? C_AMBER_DIM : MORELLO_DIM);
      gfx->drawRoundRect(352, 68, 110, 24, 4, isCarrier ? C_AMBER : MORELLO);
      printPadded(358, 76, 1, isCarrier ? C_AMBER : MORELLO, isCarrier ? C_AMBER_DIM : MORELLO_DIM,
                  isCarrier ? "CARRIER TARE" : "NORMAL TARE ", 12);
    } else {
      gfx->fillRoundRect(16, 66, 44, 44, 6, C_PANEL);
      gfx->drawRoundRect(16, 66, 44, 44, 6, C_BORDER);
      drawMark(22, 76, C_MUTED, C_MUTED);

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

    gfx->fillRoundRect(326, 216, 138, 34, 4, C_PANEL);
    printPadded(332, 222, 1, C_MUTED, C_PANEL, "RFID", 4);
    printPadded(332, 234, 1, rfidOk() ? C_OK : C_RED, C_PANEL, rfidOk() ? "OK" : "ERR", 3);
    printPadded(396, 222, 1, C_MUTED, C_PANEL, "HX711", 5);
    printPadded(396, 234, 1, hxOk() ? C_OK : C_RED, C_PANEL, hxOk() ? "OK" : "ERR", 3);
  }

  // ---------- Header Wi-Fi Pill ----------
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

  static State lastBarState = State::BOOT_CHECK;
  static int lastBarCount = -1;
  bool barDirty = full || m.state != lastBarState || (m.state == State::WEIGHING && count != lastBarCount);
  if (barDirty) {
  lastBarState = m.state;
  lastBarCount = count;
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
  }

  // ---------- Row 2 Status Card: Paw Glyph & Counter ----------
  drawPaw(395, 168, count, isStable);
  printPadded(350, 196, 1, isStable ? C_OK : (count > 0 ? MORELLO : C_MUTED), C_CARD, "Steady: " + String(count) + "/8", 12);

  // ---------- Row 3: Alert Banner OR 4-Button Touch Toolbar ----------
  if (notice.length()) {
    if (full || notice != lastNotice) {
      uint16_t bBg = noticeBad ? C_RED_DIM : C_AMBER_DIM;
      uint16_t bFg = noticeBad ? C_RED : C_AMBER;
      gfx->fillRoundRect(8, 264, 464, 50, 6, bBg);
      gfx->drawRoundRect(8, 264, 464, 50, 6, bFg);
      gfx->fillCircle(24, 289, 7, bFg);
      printPadded(22, 284, 1, bBg, bFg, "!", 1);
      printPadded(38, 281, 2, bFg, bBg, notice.substring(0, 34), 34);
      lastNotice = notice;
    }
  } else {
    lastNotice = "";
    if (full || m.state != lastToolbarState || m.petId != lastToolbarPet) {
      drawToolbar(false);
      lastToolbarState = m.state;
      lastToolbarPet = m.petId;
    }
  }
}

void drawBootCheck() {
  gfx->fillScreen(C_BG);

  gfx->fillRect(0, 0, 480, 40, C_CARD);
  gfx->drawFastHLine(0, 40, 480, MORELLO);
  drawMark(8, 8, C_INK, C_MUTED);
  printPadded(48, 12, 2, C_INK, C_CARD, "PetVerse Intake", 15);
  printPadded(340, 16, 1, C_MUTED, C_CARD, FW_VERSION, 12);

  gfx->fillRoundRect(24, 54, 432, 246, 8, C_CARD);
  gfx->drawRoundRect(24, 54, 432, 246, 8, C_BORDER);

  printPadded(44, 70, 2, C_INK, C_CARD, "Hardware Self-Test", 20);
  gfx->drawFastHLine(44, 96, 392, C_BORDER);

  printPadded(44, 114, 2, C_MUTED, C_CARD, "RFID Reader", 14);
  gfx->fillRoundRect(310, 110, 110, 24, 4, rfidOk() ? C_OK_DIM : C_RED_DIM);
  gfx->drawRoundRect(310, 110, 110, 24, 4, rfidOk() ? C_OK : C_RED);
  printPadded(324, 115, 1, rfidOk() ? C_OK : C_RED, rfidOk() ? C_OK_DIM : C_RED_DIM,
              rfidOk() ? "OK " + hex2(rfidVersion) : "NOT FOUND", 10);

  printPadded(44, 146, 2, C_MUTED, C_CARD, "HX711 Scale", 14);
  gfx->fillRoundRect(310, 142, 110, 24, 4, hxSeen ? C_OK_DIM : C_RED_DIM);
  gfx->drawRoundRect(310, 142, 110, 24, 4, hxSeen ? C_OK : C_RED);
  printPadded(330, 147, 1, hxSeen ? C_OK : C_RED, hxSeen ? C_OK_DIM : C_RED_DIM,
              hxSeen ? "READY" : "NO SENSOR", 10);

  printPadded(44, 178, 2, C_MUTED, C_CARD, "Wi-Fi Link", 14);
  gfx->fillRoundRect(310, 174, 110, 24, 4, wifiOk() ? C_OK_DIM : C_AMBER_DIM);
  gfx->drawRoundRect(310, 174, 110, 24, 4, wifiOk() ? C_OK : C_AMBER);
  printPadded(320, 179, 1, wifiOk() ? C_OK : C_AMBER, wifiOk() ? C_OK_DIM : C_AMBER_DIM,
              wifiOk() ? "CONNECTED" : "CONNECTING", 10);

  printPadded(44, 210, 2, C_MUTED, C_CARD, "Touch IRQ", 14);
  bool irqIdleHigh = digitalRead(PIN_TOUCH_IRQ) == HIGH;
  gfx->fillRoundRect(310, 206, 110, 24, 4, irqIdleHigh ? C_OK_DIM : C_AMBER_DIM);
  gfx->drawRoundRect(310, 206, 110, 24, 4, irqIdleHigh ? C_OK : C_AMBER);
  printPadded(330, 211, 1, irqIdleHigh ? C_OK : C_AMBER, irqIdleHigh ? C_OK_DIM : C_AMBER_DIM,
              irqIdleHigh ? "READY" : "CHECK PIN", 10);

  printPadded(44, 248, 2, C_MUTED, C_CARD, "Boot Count", 14);
  printPadded(320, 250, 2, MORELLO, C_CARD, "#" + String(bootCount), 6);
}

// ---------- Actions (shared by touch and the physical button) ----------
void tare() {
  if (m.state == State::SAVING) return;
  recordActivity();
  lastActiveKg = 0.0f;
  scale.tare(20);
  m.onTareHold();
  beep(80);
  Serial.printf("Tared (%s)\n", tareModeName(m.tareMode));
  drawScreen(true);
}

// Big centre button
void triggerAction() {
  recordActivity();
  setNotice("", false);
  switch (m.state) {
    case State::STABLE: {
      float kg = m.weightKg;
      if (kg < MIN_PET_KG) { setNotice("Scale reads empty - place pet", false); break; }
      if (kg > MAX_PET_KG) { setNotice("Over 15 kg limit - not saved", true); break; }
      if (m.onConfirm(DEVICE_ID, bootCount)) {
        pendingId = m.measurementId.c_str();   // fresh id for a new reading
        pendingKg = kg;
        beep(40);
        saveMeasurement();
        return;
      }
      break;
    }
    case State::FAILED:
      if (pendingId.length() && m.onConfirm(DEVICE_ID, bootCount)) {
        m.measurementId = pendingId.c_str();   // keep the SAME id so the server never stores it twice
        beep(40);
        saveMeasurement();                     // resends pendingKg, the original reading
        return;
      }
      break;
    case State::SAVED:
      exitActiveTag("done");
      return;
    case State::WEIGHING:
      beep(40); setNotice("Wait until the weight is steady", false); break;
    case State::PET_SHOWN:
      beep(40); setNotice("Place pet on scale first", false); break;
    default:
      beep(40); setNotice("Scan the pet's tag first", false); break;
  }
  drawScreen(true);
}

void triggerCancel() {
  recordActivity();
  if (!sessionActive() || m.state == State::SAVED || m.state == State::SAVING) return;
  pendingId = ""; pendingKg = 0;
  exitActiveTag("cancel");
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
}

void readTag() {
  if (!rfidOk()) return;
  digitalWrite(PIN_TFT_CS, HIGH);
  digitalWrite(PIN_TOUCH_CS, HIGH);
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;

  recordActivity();
  String uid = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  rfid.PICC_HaltA();
  lastUid = uid;
  Serial.println("Tag " + uid);
  lookupTag(uid);
}

void shortPress() {
  recordActivity();
  if (notice.length()) { setNotice("", false); drawScreen(true); return; }
  triggerAction();
}

void readButton() {
  static bool wasDown = false;
  static unsigned long downAt = 0;
  static bool held = false;
  bool down = digitalRead(PIN_BUTTON) == LOW;
  if (down) recordActivity();
  if (down && !wasDown) { downAt = millis(); held = false; }
  if (down && !held && millis() - downAt >= HOLD_MS) { held = true; tare(); }
  if (!down && wasDown && !held && millis() - downAt > 30) shortPress();
  wasDown = down;
}

void readTouch() {
  static bool wasTouching = false;
  static unsigned long touchDownAt = 0;
  static bool tareHeld = false;
  static bool tareHighlight = false;
  static int startX = 0, startY = 0;
  static int lastX = 0, lastY = 0;

  int tx = 0, ty = 0;
  bool touching = getTouchPoint(tx, ty);
  bool startedOnTare = inRect(startX, startY, BTN_TARE_X, BTN_Y, BTN_TARE_W, BTN_H);

  if (touching) {
    recordActivity();
    lastX = tx; lastY = ty;
    if (!wasTouching) {
      startX = tx; startY = ty;
      touchDownAt = millis();
      tareHeld = false;
      if (!notice.length() && inRect(startX, startY, BTN_TARE_X, BTN_Y, BTN_TARE_W, BTN_H)) {
        tareHighlight = true;
        drawToolbar(true);
      }
    } else if (!tareHeld && !notice.length() && startedOnTare &&
               inRect(tx, ty, BTN_TARE_X, BTN_Y, BTN_TARE_W, BTN_H) && millis() - touchDownAt >= HOLD_MS) {
      tareHeld = true;
      tareHighlight = false;
      tare();
    }
  } else if (wasTouching) {
    if (tareHighlight) {
      tareHighlight = false;
      if (!notice.length()) drawToolbar(false);
    }
    unsigned long dur = millis() - touchDownAt;
    if (!tareHeld && dur >= 35) {
      if (notice.length() && inRect(lastX, lastY, 8, BTN_Y, 464, BTN_H)) {   // tap the banner to dismiss
        beep(30);
        setNotice("", false);
        drawScreen(true);
      } else if (!notice.length()) {
        if (startedOnTare) {
          beep(30);
          setNotice("Hold TARE for 2 s to zero scale", false);
          drawScreen(true);
        } else if (inRect(startX, startY, BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H) &&
                   inRect(lastX, lastY, BTN_ACT_X, BTN_Y, BTN_ACT_W, BTN_H)) {
          triggerAction();
        } else if (inRect(startX, startY, BTN_CANCEL_X, BTN_Y, BTN_CANCEL_W, BTN_H) &&
                   inRect(lastX, lastY, BTN_CANCEL_X, BTN_Y, BTN_CANCEL_W, BTN_H)) {
          triggerCancel();
        }
      }
    }
  }
  wasTouching = touching;
}

void loadTouchCal() {
  TOUCH_SWAP_XY = prefs.getBool("t_swap", TOUCH_SWAP_XY);
  TOUCH_X_MIN = prefs.getInt("t_xmin", TOUCH_X_MIN);
  TOUCH_X_MAX = prefs.getInt("t_xmax", TOUCH_X_MAX);
  TOUCH_Y_MIN = prefs.getInt("t_ymin", TOUCH_Y_MIN);
  TOUCH_Y_MAX = prefs.getInt("t_ymax", TOUCH_Y_MAX);
}

void readSerial() {
  if (!Serial.available()) return;
  recordActivity();
  String line = Serial.readStringUntil('\n');
  line.trim();
  if (line == "tare") { tare(); return; }
  if (line == "touch") {
    touchDebug = !touchDebug;
    Serial.printf("Touch debug: %s\n", touchDebug ? "ON (tap screen to view raw/mapped coords)" : "OFF");
    return;
  }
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
  if (line.startsWith("tcal ")) {
    int a, b, c, d, s;
    if (sscanf(line.c_str() + 5, "%d %d %d %d %d", &a, &b, &c, &d, &s) == 5) {
      TOUCH_X_MIN = a; TOUCH_X_MAX = b; TOUCH_Y_MIN = c; TOUCH_Y_MAX = d; TOUCH_SWAP_XY = s != 0;
      prefs.putInt("t_xmin", a); prefs.putInt("t_xmax", b); prefs.putInt("t_ymin", c); prefs.putInt("t_ymax", d);
      prefs.putBool("t_swap", TOUCH_SWAP_XY);
      Serial.printf("Touch calibration saved: x %d-%d, y %d-%d, swap %d\n", a, b, c, d, s);
    } else {
      Serial.printf("Now: tcal %d %d %d %d %d   (xmin xmax ymin ymax swap)\n",
                    TOUCH_X_MIN, TOUCH_X_MAX, TOUCH_Y_MIN, TOUCH_Y_MAX, TOUCH_SWAP_XY ? 1 : 0);
    }
    return;
  }
  Serial.println("Commands: tare | cal <kg> | status | touch | tcal <xmin> <xmax> <ymin> <ymax> <swap 0/1>");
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
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_TOUCH_IRQ, INPUT);   // input-only pin with no internal pull-up: needs 10k to 3V3 if the module lacks one

  // Deselect all 3 SPI devices before starting bus
  pinMode(PIN_TFT_CS, OUTPUT);   digitalWrite(PIN_TFT_CS, HIGH);
  pinMode(PIN_TOUCH_CS, OUTPUT); digitalWrite(PIN_TOUCH_CS, HIGH);
  pinMode(PIN_RC522_SS, OUTPUT); digitalWrite(PIN_RC522_SS, HIGH);

  prefs.begin("petverse", false);
  bootCount = prefs.getUInt("boot", 0) + 1;
  prefs.putUInt("boot", bootCount);
  loadTouchCal();
  Serial.printf("PetVerse %s boot %u\n", FW_VERSION, (unsigned)bootCount);

  SPI.begin(PIN_SCK, PIN_MISO, PIN_MOSI);
  gfx->begin(20000000);
  checkReader();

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
  readTouch();
  readButton();
  readSerial();

  // Info notices clear themselves; error notices stay until tapped
  if (notice.length() && !noticeBad && now - noticeAt >= NOTICE_MS) { setNotice("", false); drawScreen(true); }

  // End the session after inactivity - but never while a pet is standing on the scale,
  // never while saving, and never with an unsaved failed reading (RETRY or CANCEL decides).
  bool petOnScale = currentKg >= MIN_PET_KG &&
                    (m.state == State::PET_SHOWN || m.state == State::WEIGHING || m.state == State::STABLE);
  bool canTimeOut = sessionActive() && !petOnScale && m.state != State::SAVING && m.state != State::FAILED;
  unsigned long activeTimeout = (m.state == State::SAVED) ? SAVED_TIMEOUT_MS : INACTIVITY_TIMEOUT_MS;
  if (petOnScale) recordActivity();
  if (canTimeOut && now - lastActivityMs >= activeTimeout) {
    exitActiveTag("inactivity timeout");
  } else if (m.state == State::READY && lastUid.length() > 0 && now - lastActivityMs >= INACTIVITY_TIMEOUT_MS) {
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