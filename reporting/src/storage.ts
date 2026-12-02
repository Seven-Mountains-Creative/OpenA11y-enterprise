import { createReadStream, existsSync } from "node:fs";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import {
  findMonorepoRoot,
  legacyLocalReportStorageRoots,
  resolveLocalReportStorageRoot,
} from "./paths.js";

export interface ReportStorage {
  put(key: string, data: Buffer, contentType?: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /** Absolute or logical URI for logging (not necessarily public). */
  resolveUri(key: string): string;
  openReadStream(key: string): Promise<Readable>;
}

function sanitizeKey(key: string): string {
  return key.replace(/\\/g, "/").replace(/\.\./g, "").replace(/^\/+/, "");
}

/** Local filesystem storage for development / single-node deploy. */
export class LocalReportStorage implements ReportStorage {
  constructor(
    private readonly rootDir: string,
    private readonly legacyRoots: string[] = []
  ) {}

  private abs(key: string, root: string = this.rootDir): string {
    return path.join(root, sanitizeKey(key));
  }

  /** Prefer canonical root; fall back to legacy worker/api package-relative dirs. */
  private resolveExisting(key: string): string | null {
    const primary = this.abs(key);
    if (existsSync(primary)) return primary;
    for (const root of this.legacyRoots) {
      const candidate = this.abs(key, root);
      if (existsSync(candidate)) return candidate;
    }
    return null;
  }

  async put(key: string, data: Buffer): Promise<string> {
    const full = this.abs(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
    return key;
  }

  async get(key: string): Promise<Buffer> {
    const found = this.resolveExisting(key);
    if (!found) {
      throw Object.assign(new Error(`ENOENT: no such file or directory, open '${this.abs(key)}'`), {
        code: "ENOENT",
      });
    }
    // Heal split roots: copy legacy → canonical so future reads stay consistent.
    const primary = this.abs(key);
    if (found !== primary) {
      await mkdir(path.dirname(primary), { recursive: true });
      try {
        await copyFile(found, primary);
        return readFile(primary);
      } catch {
        return readFile(found);
      }
    }
    return readFile(found);
  }

  async exists(key: string): Promise<boolean> {
    return this.resolveExisting(key) !== null;
  }

  resolveUri(key: string): string {
    const found = this.resolveExisting(key) ?? this.abs(key);
    return `file://${found.replace(/\\/g, "/")}`;
  }

  async openReadStream(key: string): Promise<Readable> {
    const found = this.resolveExisting(key);
    if (!found) {
      throw Object.assign(new Error(`ENOENT: no such file or directory, open '${this.abs(key)}'`), {
        code: "ENOENT",
      });
    }
    return createReadStream(found);
  }
}

/**
 * S3-compatible interface stub — implement with AWS SDK / MinIO in a later hardening pass.
 * Throwing keeps misconfiguration obvious; do not silently no-op.
 */
export class S3ReportStorage implements ReportStorage {
  constructor(
    private readonly opts: {
      bucket: string;
      region?: string;
      endpoint?: string;
      accessKeyId?: string;
      secretAccessKey?: string;
      prefix?: string;
    }
  ) {}

  private notImplemented(): never {
    throw new Error(
      "S3ReportStorage is an interface stub. Set REPORT_STORAGE=local for now, or implement put/get with your S3 SDK."
    );
  }

  async put(): Promise<string> {
    this.notImplemented();
  }
  async get(): Promise<Buffer> {
    this.notImplemented();
  }
  async exists(): Promise<boolean> {
    this.notImplemented();
  }
  resolveUri(key: string): string {
    const prefix = this.opts.prefix ? `${this.opts.prefix.replace(/\/$/, "")}/` : "";
    return `s3://${this.opts.bucket}/${prefix}${key}`;
  }
  async openReadStream(): Promise<Readable> {
    this.notImplemented();
  }
}

export function createReportStorageFromEnv(): ReportStorage {
  const mode = (process.env.REPORT_STORAGE ?? "local").toLowerCase();
  if (mode === "s3") {
    const bucket = process.env.REPORT_S3_BUCKET?.trim();
    if (!bucket) throw new Error("REPORT_S3_BUCKET required when REPORT_STORAGE=s3");
    return new S3ReportStorage({
      bucket,
      region: process.env.REPORT_S3_REGION,
      endpoint: process.env.REPORT_S3_ENDPOINT,
      accessKeyId: process.env.REPORT_S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.REPORT_S3_SECRET_ACCESS_KEY,
      prefix: process.env.REPORT_S3_PREFIX,
    });
  }
  const root = resolveLocalReportStorageRoot();
  const legacy = legacyLocalReportStorageRoots(findMonorepoRoot()).filter((dir) => dir !== root);
  return new LocalReportStorage(root, legacy);
}
