// Copies the design-taste-frontend kit into public/assets byte for byte. Never edit the copy.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
const src = path.join(os.homedir(), ".claude/skills/design-taste-frontend/assets");
const dst = path.join(process.cwd(), "public/assets");
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(fs.realpathSync(src), dst, { recursive: true, dereference: true });
console.log("kit synced ->", dst);
