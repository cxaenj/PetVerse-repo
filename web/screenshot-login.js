// Plain JS Playwright screenshot for PetVerse /login
const { chromium } = require("@playwright/test");
const path = require("path");

const BASE = "http://localhost:3777";
const OUT = path.resolve(__dirname);
const DESKTOP = { width: 1440, height: 900 };
const MOBILE  = { width: 390,  height: 844 };

(async () => {
  const browser = await chromium.launch({ headless: true });

  // ── Desktop ─────────────────────────────────────────────
  const dPage = await browser.newPage();
  await dPage.setViewportSize(DESKTOP);
  const dErrors = [];
  dPage.on("console", msg => { if (msg.type() === "error") dErrors.push(msg.text()); });
  dPage.on("pageerror", err => dErrors.push(err.message));
  await dPage.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  const dShot = path.join(OUT, "login-desktop.png");
  await dPage.screenshot({ path: dShot, fullPage: false });

  // ── Mobile ───────────────────────────────────────────────
  const mPage = await browser.newPage();
  await mPage.setViewportSize(MOBILE);
  const mErrors = [];
  mPage.on("console", msg => { if (msg.type() === "error") mErrors.push(msg.text()); });
  mPage.on("pageerror", err => mErrors.push(err.message));
  await mPage.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  const mShot = path.join(OUT, "login-mobile.png");
  await mPage.screenshot({ path: mShot, fullPage: false });

  await browser.close();

  console.log("DESKTOP_SHOT:", dShot);
  console.log("DESKTOP_ERRORS:", JSON.stringify(dErrors));
  console.log("MOBILE_SHOT:", mShot);
  console.log("MOBILE_ERRORS:", JSON.stringify(mErrors));
})().catch(e => { console.error(e); process.exit(1); });
