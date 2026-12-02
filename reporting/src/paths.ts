import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Walk upward until we find the monorepo root (package.json with workspaces).
 * Falls back to `start` if nothing matches.
 */
export function findMonorepoRoot(start: string = process.cwd()): string {
  const candidates = [path.resolve(start)];
  try {
    candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".."));
  } catch {
    /* ignore — CJS / unusual loaders */
  }

  for (const candidate of candidates) {
    let dir = candidate;
    for (;;) {
      const pkgPath = path.join(dir, "package.json");
      if (existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { workspaces?: unknown };
          if (pkg.workspaces) return dir;
        } catch {
          /* keep walking */
        }
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return path.resolve(start);
}

/**
 * Local report root shared by API + worker.
 * Relative REPORT_STORAGE_DIR values are resolved from the monorepo root
 * (not process.cwd()), so downloads work regardless of which package launches Node.
 */
export function resolveLocalReportStorageRoot(
  envDir: string | undefined = process.env.REPORT_STORAGE_DIR
): string {
  const configured = envDir?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(findMonorepoRoot(), configured);
  }
  return path.resolve(findMonorepoRoot(), ".data", "reports");
}

/** Legacy per-package roots from before monorepo-root unification. */
export function legacyLocalReportStorageRoots(repoRoot: string = findMonorepoRoot()): string[] {
  return [
    path.join(repoRoot, "worker", ".data", "reports"),
    path.join(repoRoot, "api", ".data", "reports"),
    path.join(repoRoot, "reporting", ".data", "reports"),
  ];
}
