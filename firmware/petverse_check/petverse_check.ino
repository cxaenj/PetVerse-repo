/*
  PetVerse - Parts Check (single file)
  ESP32 joins the Wi-Fi set in secrets.h and serves a plain web page (no JavaScript)
  that shows the status of every part and lets you test each one.

  Open in a browser on the same Wi-Fi:  http://petverse.local
  (or the IP address shown on the TFT / Serial Monitor at 115200)

  Libraries (Arduino IDE > Library Manager):
    - GFX Library for Arduino  by Moon On Our Nation   (display, set up in this file)
    - MFRC522                  by GithubCommunity
    - HX711                    by Bogdan Necula
  Board: ESP32 Dev Module

  Pins:
    TFT  CS 27, RESET 26, DC/RS 25, SDI(MOSI) 23, SCK 18, LED 3V3, VCC 3V3, SDO(MISO) not connected
    RC522 SDA 21, RST 22, SCK 18, MOSI 23, MISO 19, 3.3V, GND
    HX711 DT 32, SCK 33, VCC 3V3      Load cell: Red E+, Green E-, Black A+, White A-
    LEDs  green 4, red 13, blue 14 (each through 330 ohm to GND)
    Buzzer 16    Button 17 (other leg to GND)
*/

#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>
#include <Preferences.h>
#include <SPI.h>
#include <MFRC522.h>
#include <HX711.h>
#include <Arduino_GFX_Library.h>

// ---------- Wi-Fi ----------
#include "secrets.h"   // WIFI_SSID, WIFI_PASS (copy secrets.example.h)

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

// ---------- Objects ----------
Arduino_DataBus *bus = new Arduino_HWSPI(PIN_TFT_DC, PIN_TFT_CS, PIN_SCK, PIN_MOSI, PIN_MISO, &SPI);
Arduino_GFX *gfx = new Arduino_ILI9488_18bit(bus, PIN_TFT_RST, 1 /* landscape */, false);
MFRC522 rfid(PIN_RC522_SS, PIN_RC522_RST);
HX711 scale;
WebServer server(80);
Preferences prefs;

// ---------- Status ----------
byte rfidVersion = 0;
String lastTag = "none yet";
unsigned long lastTagAt = 0;
long hxRaw = 0;
float weightKg = 0;
bool hxSeen = false;
unsigned long hxLastOk = 0;
bool buttonDown = false;
int buttonPresses = 0;
unsigned long tftTestAt = 0;
String lastAction = "";

// Colours (RGB565)
const uint16_t TEAL = 0x0BAD, C_WHITE = 0xFFFF, C_BLACK = 0x0000, C_RED = 0xF800, C_GREEN = 0x07E0,
               C_BLUE = 0x001F, C_OK = 0x0400, C_LINK = 0x2B3C;

// ---------- Helpers ----------
bool rfidOk() { return rfidVersion != 0x00 && rfidVersion != 0xFF; }
bool hxOk()   { return hxSeen && millis() - hxLastOk < 2000; }
String hex2(byte b) { char s[5]; sprintf(s, "0x%02X", b); return String(s); }
String ago(unsigned long t) { if (!t) return "never"; return String((millis() - t) / 1000) + " s ago"; }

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

void tftColorTest() {
  uint16_t c[] = { C_RED, C_GREEN, C_BLUE, C_WHITE, C_BLACK, TEAL };
  for (int i = 0; i < 6; i++) { gfx->fillScreen(c[i]); delay(300); }
  tftTestAt = millis();
  drawScreen(true);
}

// ---------- TFT status screen ----------
void tftLine(int y, const String &label, const String &value, uint16_t color) {
  gfx->setTextSize(2);
  gfx->setTextColor(C_BLACK, C_WHITE); gfx->setCursor(12, y); gfx->print(label);
  gfx->setTextColor(color, C_WHITE); gfx->setCursor(150, y);
  String v = value; while (v.length() < 26) v += ' ';   // overwrite old text
  gfx->print(v);
}

void drawScreen(bool full) {
  if (full) {
    gfx->fillScreen(C_WHITE);
    gfx->fillRect(0, 0, 480, 40, TEAL);
    gfx->setTextSize(2); gfx->setTextColor(C_WHITE); gfx->setCursor(12, 12); gfx->print("PetVerse Parts Check");
  }
  bool wifi = WiFi.status() == WL_CONNECTED;
  String ip = WiFi.localIP().toString();
  tftLine(60,  "Wi-Fi",    wifi ? String("OK ") + ip : String("connecting..."), wifi ? C_OK : C_RED);
  tftLine(90,  "Website",  wifi ? String("http://petverse.local") : String("-"), C_LINK);
  tftLine(120, "RC522",    rfidOk() ? String("OK ") + hex2(rfidVersion) : String("NOT FOUND ") + hex2(rfidVersion), rfidOk() ? C_OK : C_RED);
  tftLine(150, "Last tag", lastTag, C_BLACK);
  tftLine(180, "HX711",    hxOk() ? String("OK") : String("NOT RESPONDING"), hxOk() ? C_OK : C_RED);
  tftLine(210, "Weight",   String(weightKg, 2) + " kg", C_BLACK);
  tftLine(240, "Raw",      String(hxRaw), C_BLACK);
  tftLine(270, "Button",   buttonDown ? String("PRESSED") : String("released (") + String(buttonPresses) + ")", buttonDown ? C_LINK : C_BLACK);
}

// ---------- Web page (plain HTML, no JavaScript) ----------
String row(const String &part, bool ok, const String &status, const String &details, const String &test) {
  return "<tr><td><b>" + part + "</b></td><td><span class='" + String(ok ? "ok" : "bad") + "'>" + status +
         "</span></td><td>" + details + "</td><td>" + test + "</td></tr>";
}

String page(const String &title, const String &body, bool refresh) {
  String h = "<!DOCTYPE html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>";
  if (refresh) h += "<meta http-equiv='refresh' content='3'>";
  h += "<title>" + title + "</title><style>"
       "body{font-family:Arial,sans-serif;background:#F8FAFC;color:#1E293B;margin:0}"
       "header{background:#0F766E;color:#fff;padding:14px 20px;font-size:20px;font-weight:bold}"
       "main{max-width:1000px;margin:auto;padding:16px}"
       "table{width:100%;border-collapse:collapse;background:#fff}"
       "td,th{border:1px solid #E2E8F0;padding:10px;text-align:left;vertical-align:top;font-size:15px}"
       "th{background:#F1F5F9}"
       ".ok{background:#DCFCE7;color:#16A34A;padding:2px 8px;border-radius:9px;font-weight:bold}"
       ".bad{background:#FEE2E2;color:#DC2626;padding:2px 8px;border-radius:9px;font-weight:bold}"
       ".info{background:#DBEAFE;color:#2563EB;padding:2px 8px;border-radius:9px;font-weight:bold}"
       "a.btn,button{display:inline-block;background:#0F766E;color:#fff;padding:6px 12px;border-radius:6px;text-decoration:none;border:0;font-size:14px;margin:2px}"
       "small{color:#64748B}.note{background:#FEF3C7;padding:10px;border-radius:6px}"
       "</style></head><body><header>PetVerse &middot; " + title + "</header><main>" + body + "</main></body></html>";
  return h;
}

void handleRoot() {
  bool wifi = WiFi.status() == WL_CONNECTED;
  String b;
  if (lastAction.length()) { b += "<p class='note'>" + lastAction + "</p>"; lastAction = ""; }
  b += "<p><small>Page refreshes every 3 seconds. Uptime " + String(millis() / 1000) + " s.</small></p>";
  b += "<table><tr><th>Part</th><th>Status</th><th>Details</th><th>Test</th></tr>";

  b += row("Wi-Fi", wifi, wifi ? "Connected" : "Not connected",
           "Network: " + String(WIFI_SSID) + "<br>IP: " + WiFi.localIP().toString() + "<br>Signal: " + String(WiFi.RSSI()) + " dBm",
           "<small>Signal better than -70 dBm is good</small>");

  b += row("RC522 tag reader", rfidOk(), rfidOk() ? "Found" : "Not found",
           "Version register: " + hex2(rfidVersion) + "<br>Last tag: <b>" + lastTag + "</b> (" + ago(lastTagAt) + ")" +
           (rfidOk() ? "<br><small>Tap a tag; its UID appears here.</small>"
                     : "<br><small>0x00/0xFF = no reply. Check 3.3V power, soldered header, SDA 21, RST 22, SCK 18, MOSI 23, MISO 19, and that the TFT SDO pin is NOT connected.</small>"),
           "<a class='btn' href='/rfid'>Re-check reader</a>");

  b += row("HX711 + load cell", hxOk(), hxOk() ? "Responding" : "Not responding",
           "Weight: <b>" + String(weightKg, 3) + " kg</b><br>Raw: " + String(hxRaw) +
           "<br>Calibration factor: " + String(scale.get_scale(), 2) +
           (hxOk() ? "<br><small>Press the platform: raw should change. Negative weight = swap black/white wires.</small>"
                   : "<br><small>Check DT 32, SCK 33, VCC 3V3, GND.</small>"),
           "<a class='btn' href='/tare'>Tare (zero)</a> <a class='btn' href='/cal'>Calibrate</a>");

  b += row("3.5\" TFT display", true, "Check by eye",
           "Last screen test: " + ago(tftTestAt) + "<br><small>Cannot be detected automatically (SDO not connected). Press the test: the screen should flash red, green, blue, white, black.</small>",
           "<a class='btn' href='/tft'>Test screen</a>");

  b += row("Green LED (GPIO 4)", true, "Check by eye", "<small>Should blink 3 times.</small>", "<a class='btn' href='/led?c=green'>Blink</a>");
  b += row("Red LED (GPIO 13)", true, "Check by eye", "<small>Should blink 3 times.</small>", "<a class='btn' href='/led?c=red'>Blink</a>");
  b += row("Blue LED (GPIO 14)", true, "Check by eye", "<small>Should blink 3 times.</small>", "<a class='btn' href='/led?c=blue'>Blink</a>");
  b += row("Buzzer (GPIO 16)", true, "Check by ear", "<small>Should beep twice.</small>", "<a class='btn' href='/beep'>Beep</a>");

  b += row("Push button (GPIO 17)", true, buttonDown ? "PRESSED" : "Released",
           "Presses counted: <b>" + String(buttonPresses) + "</b><br><small>Press it: the count should go up. Holding 2 s zeroes the scale.</small>", "-");

  b += "</table>";
  server.send(200, "text/html", page("Parts Check", b, true));
}

void goHome(const String &msg) {
  lastAction = msg;
  server.sendHeader("Location", "/");
  server.send(303);
}

void handleCal() {
  if (server.hasArg("kg")) {
    float known = server.arg("kg").toFloat();
    if (known <= 0) return goHome("Calibration: enter a weight above 0.");
    double raw = scale.get_value(20);
    float factor = raw / known;
    scale.set_scale(factor);
    prefs.putFloat("factor", factor);
    return goHome("Calibrated with " + String(known, 3) + " kg. New factor " + String(factor, 2) + ". Check with a different known weight.");
  }
  String b = "<ol><li>Remove everything from the platform, then <a href='/tare'>tare</a>.</li>"
             "<li>Put a known weight on the platform (e.g. a 1 kg pack).</li>"
             "<li>Enter its weight and press Calibrate.</li></ol>"
             "<form action='/cal' method='get'>Known weight (kg): <input name='kg' value='1.000' size='8'> <button>Calibrate</button></form>"
             "<p><a href='/'>Back</a></p>";
  server.send(200, "text/html", page("Calibrate", b, false));
}

void setupWeb() {
  server.on("/", handleRoot);
  server.on("/rfid", [] { checkReader(); goHome("Reader checked: version " + hex2(rfidVersion) + (rfidOk() ? " (OK)" : " (not found)")); });
  server.on("/tare", [] { scale.tare(20); goHome("Scale zeroed. Weight should read about 0.000 kg."); });
  server.on("/cal", handleCal);
  server.on("/tft", [] { tftColorTest(); goHome("Screen test done. Did it flash red, green, blue, white, black?"); });
  server.on("/beep", [] { beep(150); delay(150); beep(150); goHome("Buzzer test done. Did you hear 2 beeps?"); });
  server.on("/led", [] {
    String c = server.arg("c");
    int pin = c == "green" ? PIN_GREEN : c == "red" ? PIN_RED : PIN_BLUE;
    blink(pin);
    goHome(c + " LED test done. Did it blink 3 times?");
  });
  server.onNotFound([] { server.send(404, "text/plain", "Not found"); });
  server.begin();
}

// ---------- Setup / loop ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_GREEN, OUTPUT); pinMode(PIN_RED, OUTPUT); pinMode(PIN_BLUE, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT); pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_TFT_CS, OUTPUT); digitalWrite(PIN_TFT_CS, HIGH);     // both SPI parts deselected
  pinMode(PIN_RC522_SS, OUTPUT); digitalWrite(PIN_RC522_SS, HIGH);

  SPI.begin(PIN_SCK, PIN_MISO, PIN_MOSI);
  gfx->begin(20000000);
  drawScreen(true);

  checkReader();

  prefs.begin("petverse", false);
  scale.begin(PIN_HX_DT, PIN_HX_SCK);
  scale.set_scale(prefs.getFloat("factor", 100000.0));
  if (scale.wait_ready_timeout(1000)) { scale.tare(20); hxSeen = true; hxLastOk = millis(); }
  Serial.printf("HX711 %s\n", hxSeen ? "OK" : "NOT RESPONDING");

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting to Wi-Fi");
  for (int i = 0; i < 60 && WiFi.status() != WL_CONNECTED; i++) { delay(250); Serial.print("."); }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("Wi-Fi OK. Open http://" + WiFi.localIP().toString() + "  or  http://petverse.local");
    MDNS.begin("petverse");
  } else Serial.println("Wi-Fi not connected (is Trolli 2.4 GHz?). Will keep trying.");
  setupWeb();
  digitalWrite(PIN_BLUE, WiFi.status() == WL_CONNECTED);
  beep(80);
  drawScreen(true);
}

void loop() {
  server.handleClient();

  // Wi-Fi reconnect
  static unsigned long lastTry = 0;
  if (WiFi.status() != WL_CONNECTED && millis() - lastTry > 10000) { lastTry = millis(); WiFi.reconnect(); }
  digitalWrite(PIN_BLUE, WiFi.status() == WL_CONNECTED);

  // Scale
  if (scale.is_ready()) {
    hxRaw = scale.read();
    weightKg = (hxRaw - scale.get_offset()) / scale.get_scale();
    hxSeen = true; hxLastOk = millis();
  }

  // Tags
  if (rfidOk() && rfid.PICC_IsNewCardPresent() && rfid.PICC_ReadCardSerial()) {
    lastTag = "";
    for (byte i = 0; i < rfid.uid.size; i++) { if (rfid.uid.uidByte[i] < 0x10) lastTag += "0"; lastTag += String(rfid.uid.uidByte[i], HEX); }
    lastTag.toUpperCase();
    lastTagAt = millis();
    rfid.PICC_HaltA();
    Serial.println("Tag " + lastTag);
    digitalWrite(PIN_GREEN, HIGH); beep(80); digitalWrite(PIN_GREEN, LOW);
  }

  // Button (hold 2 s = tare)
  static unsigned long downAt = 0;
  bool down = digitalRead(PIN_BUTTON) == LOW;
  if (down && !buttonDown) { downAt = millis(); buttonPresses++; }
  if (down && downAt && millis() - downAt > 2000) { scale.tare(20); beep(80); downAt = 0; Serial.println("Tared by button"); }
  buttonDown = down;

  // Refresh the TFT twice a second
  static unsigned long lastDraw = 0;
  if (millis() - lastDraw > 500) { lastDraw = millis(); drawScreen(false); }
}
