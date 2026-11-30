#!/usr/bin/env node
// Anti-slop design lint. Scans src/**/*.{ts,tsx,css} and public/site/**/*.css
// (never public/assets, the kit copy) and prints `file:line rule-id snippet` per hit.
// Exit 1 when anything is found. A line containing `design-lint-disable-line` is skipped.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** @typedef {{ file: string, line: number, rule: string, snippet: string }} LintHit */

const GRADIENT_FN = /\b(repeating-linear|repeating-radial|linear|radial|conic)-gradient\(/g;

// Tailwind colour names plus this project's @theme colour names.
const TW_COLORS = [
  "transparent", "current", "currentColor", "black", "white", "inherit",
  "slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime",
  "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia",
  "pink", "rose", "bg", "surface", "panel", "ink", "muted", "line", "accent", "ok", "warn", "bad",
];

/** Line-based rules: [rule-id, regex]. Regexes are tested per line. */
const LINE_RULES = [
  ["tw-gradient", /(?<![\w-])(bg-linear-|bg-radial\b|bg-radial-|bg-conic\b|bg-conic-|bg-gradient-)/],
  ["tw-gradient", new RegExp(`(?<![\\w-])(from|via|to)-(\\[|(${TW_COLORS.join("|")})(?![\\w]))`)],
  ["svg-gradient", /<linearGradient|<radialGradient|\blinearGradient\b|\bradialGradient\b/],
  ["recharts-area", /<Area\b/],
  ["blur", /backdrop-filter|backdrop-blur|(?<![\w-])blur-|filter\s*:\s*blur\(/],
  ["purple", /\b(purple|violet|indigo|fuchsia|lavender)\b/i],
  ["shadow", /(?<![\w-])shadow-(md|lg|xl|2xl)\b/],
  ["radius", /(?<![\w-])rounded-(?:[a-z]{1,2}-)?(2xl|3xl)\b/],
  ["anim", /(?<![\w-])animate-(bounce|ping)\b/],
];

// Extended_Pictographic includes (c), (R) and TM; those are ordinary text symbols.
const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
const SLOP_ICON = /^(Sparkles?|Wand\w*|Bot\w*|Rocket\w*|Zap\w*)$/;
const LUCIDE_IMPORT = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']lucide-react["']/g;
const HEX = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

/** Split a CSS argument list on top-level commas. */
function splitArgs(s) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Return the text inside the parens that open at index `open`, or null if unbalanced. */
function readParens(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return null;
}

/** True when every colour stop of a gradient argument list is the same colour. */
export function gradientIsFlat(args) {
  const parts = splitArgs(args);
  const colors = [];
  for (const raw of parts) {
    const p = raw.trim();
    if (/^(to\s|at\s|from\s|in\s)/i.test(p)) continue; // direction / position / interpolation
    if (/^-?[\d.]+(deg|turn|rad|grad)$/i.test(p)) continue; // angle
    if (/^(circle|ellipse|closest|farthest)/i.test(p)) continue; // radial shape
    // Drop trailing stop positions such as "50%" or "10px 20px".
    const color = p.replace(/(\s+-?[\d.]+(%|px|em|rem|deg|turn)?)+$/i, "").trim().toLowerCase();
    if (color) colors.push(color.replace(/\s+/g, ""));
  }
  return colors.length > 0 && colors.every((c) => c === colors[0]);
}

function hexHue(hex) {
  let h = hex;
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return { hue: 0, sat: 0 };
  let hue;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue = (hue * 60 + 360) % 360;
  const l = (max + min) / 2;
  const sat = d / (1 - Math.abs(2 * l - 1));
  return { hue, sat };
}

function lineAt(text, index) {
  let n = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text[i] === "\n") n++;
  return n;
}

function snip(s) {
  const t = s.trim();
  return t.length > 120 ? `${t.slice(0, 117)}...` : t;
}

/**
 * Lint one file's text.
 * @param {string} text
 * @param {string} [filename]
 * @returns {LintHit[]}
 */
export function lintText(text, filename = "<text>") {
  /** @type {LintHit[]} */
  const hits = [];
  const lines = text.split("\n");
  const skip = (n) => (lines[n - 1] ?? "").includes("design-lint-disable-line");
  const add = (line, rule) => {
    if (skip(line)) return;
    if (hits.some((h) => h.line === line && h.rule === rule)) return;
    hits.push({ file: filename, line, rule, snippet: snip(lines[line - 1] ?? "") });
  };

  // CSS gradient functions, unless every stop is the same colour.
  for (const m of text.matchAll(GRADIENT_FN)) {
    const open = m.index + m[0].length - 1;
    const args = readParens(text, open);
    if (args === null || !gradientIsFlat(args)) add(lineAt(text, m.index), "gradient");
  }

  lines.forEach((line, i) => {
    for (const [rule, re] of LINE_RULES) if (re.test(line)) add(i + 1, rule);
    if (EMOJI.test(line)) add(i + 1, "emoji");
    for (const m of line.matchAll(HEX)) {
      const { hue, sat } = hexHue(m[1]);
      if (sat >= 0.25 && hue >= 255 && hue <= 320) add(i + 1, "purple");
    }
  });

  for (const m of text.matchAll(LUCIDE_IMPORT)) {
    const names = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, "").trim());
    if (names.some((n) => SLOP_ICON.test(n.replace(/Icon$/, "")))) add(lineAt(text, m.index), "slop-icons");
  }

  return hits.sort((a, b) => a.line - b.line);
}

function walk(dir, exts, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, exts, out);
    else if (exts.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

/**
 * Lint the web project rooted at `root` (the folder that holds src/ and public/).
 * @param {string} root
 * @returns {LintHit[]}
 */
export function lintRepo(root) {
  const files = [
    ...walk(path.join(root, "src"), [".ts", ".tsx", ".css"], []),
    ...walk(path.join(root, "public", "site"), [".css"], []),
  ];
  return files.flatMap((f) => lintText(readFileSync(f, "utf8"), path.relative(root, f)));
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const hits = lintRepo(root);
  for (const h of hits) console.log(`${h.file}:${h.line} ${h.rule} ${h.snippet}`);
  if (hits.length) {
    console.error(`design-lint: ${hits.length} hit(s)`);
    process.exit(1);
  }
  console.log("design-lint: clean");
}
