/**
 * Lightweight lint without ESLint churn: fail on common secret footguns in source.
 * Not a full style linter.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const roots = ["api/src", "worker/src", "shared/src", "plesk/src", "dashboard/src", "scanner/src"];
const forbidden = [
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN (RSA |OPENSSH )?PRIVATE KEY-----/,
  /password\s*=\s*["'][^"']{8,}["']/i,
];

const skipDirs = new Set(["node_modules", "dist", ".git"]);

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (skipDirs.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name) && !name.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

let failures = 0;
for (const r of roots) {
  for (const file of walk(join(root, r))) {
    const text = readFileSync(file, "utf8");
    for (const re of forbidden) {
      if (re.test(text)) {
        console.error(`lint: forbidden pattern ${re} in ${relative(root, file)}`);
        failures += 1;
      }
    }
  }
}

if (failures) {
  console.error(`lint-check failed (${failures})`);
  process.exit(1);
}
console.log("lint-check ok (secret footgun scan)");
