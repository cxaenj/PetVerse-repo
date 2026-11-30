// Generates src/styles/motion.css from src/lib/motion (run: npm run motion:css).
// tests/motion/motion-css.test.ts fails if the file drifts from the equations.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { renderMotionCss } from "../src/lib/motion/tokens";

writeFileSync(path.resolve(__dirname, "../src/styles/motion.css"), renderMotionCss());
console.log("wrote src/styles/motion.css");
