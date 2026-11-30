import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderMotionCss } from "@/lib/motion";

describe("motion.css", () => {
  it("is in sync with the spring equations (run npm run motion:css)", () => {
    const file = readFileSync(path.resolve(__dirname, "../../src/styles/motion.css"), "utf8");
    expect(file).toBe(renderMotionCss());
  });
});
