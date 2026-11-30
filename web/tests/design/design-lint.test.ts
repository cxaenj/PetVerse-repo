import { describe, expect, it } from "vitest";
import path from "node:path";
import { lintRepo, lintText } from "../../scripts/design-lint.mjs";

const rules = (text: string) => lintText(text, "fixture.tsx").map((h) => h.rule);

describe("design lint fixtures", () => {
  it("flags Tailwind gradient utilities", () => {
    expect(rules(`<div className="bg-linear-to-r p-4" />`)).toContain("tw-gradient");
    expect(rules(`<div className="bg-gradient-to-b" />`)).toContain("tw-gradient");
  });

  it("flags gradient colour stops", () => {
    expect(rules(`<div className="bg-linear-to-r from-transparent to-black" />`)).toContain("tw-gradient");
    expect(rules(`<div className="from-[#000] via-teal-500" />`)).toContain("tw-gradient");
  });

  it("flags a CSS gradient with different stops", () => {
    expect(rules(`.a { background: linear-gradient(red, blue); }`)).toEqual(["gradient"]);
    expect(rules(`.a { background: radial-gradient(circle at top, #fff 0%, #000 100%); }`)).toEqual(["gradient"]);
  });

  it("allows a gradient whose stops are identical", () => {
    expect(rules(`.a { background: linear-gradient(currentColor, currentColor); }`)).toEqual([]);
    expect(rules(`.a { background-image: linear-gradient(to right, #0f766e 0%, #0F766E 100%); }`)).toEqual([]);
  });

  it("flags SVG gradients and Recharts areas", () => {
    expect(rules(`<linearGradient id="g" />`)).toContain("svg-gradient");
    expect(rules(`<Area dataKey="w" />`)).toContain("recharts-area");
  });

  it("flags emoji", () => {
    expect(rules(`const t = "Ready \u{1F431}";`)).toContain("emoji");
  });

  it("allows copyright and trademark signs", () => {
    expect(rules(`<p>© 2026 PetVerse™</p>`)).toEqual([]);
  });

  it("flags blur", () => {
    expect(rules(`<div className="backdrop-blur" />`)).toContain("blur");
    expect(rules(`.a { backdrop-filter: blur(8px); }`)).toContain("blur");
    expect(rules(`<div className="blur-sm" />`)).toContain("blur");
  });

  it("flags purple", () => {
    expect(rules(`<p className="text-violet-500" />`)).toContain("purple");
    expect(rules(`.a { color: #7c3aed; }`)).toContain("purple");
  });

  it("flags heavy shadows, big radii and attention animations", () => {
    expect(rules(`<div className="shadow-lg" />`)).toContain("shadow");
    expect(rules(`<div className="rounded-2xl" />`)).toContain("radius");
    expect(rules(`<div className="rounded-t-3xl" />`)).toContain("radius");
    expect(rules(`<span className="animate-ping" />`)).toContain("anim");
  });

  it("flags slop icons from lucide", () => {
    expect(rules(`import { Sparkles } from "lucide-react";`)).toEqual(["slop-icons"]);
    expect(rules(`import {\n  Cat,\n  Rocket as Go,\n} from "lucide-react";`)).toEqual(["slop-icons"]);
    expect(rules(`import { Cat, PawPrint } from "lucide-react";`)).toEqual([]);
  });

  it("passes a normal class string", () => {
    expect(
      rules(`<a className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm text-muted shadow-none" href="/app/live">Live</a>`),
    ).toEqual([]);
  });

  it("reports file, line and snippet", () => {
    const [hit] = lintText(`ok\n<div className="bg-linear-to-r" />`, "x.tsx");
    expect(hit).toMatchObject({ file: "x.tsx", line: 2, rule: "tw-gradient" });
    expect(hit.snippet).toContain("bg-linear-to-r");
  });
});

describe("design lint on the repo", () => {
  it("finds nothing in src and public/site", () => {
    const hits = lintRepo(path.resolve(__dirname, "../.."));
    expect(hits.map((h) => `${h.file}:${h.line} ${h.rule} ${h.snippet}`)).toEqual([]);
  });
});
