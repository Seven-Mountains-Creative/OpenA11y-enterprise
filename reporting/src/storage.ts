import { createReadStream, existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";

export interface ReportStorage {
  put(key: string, data: Buffer, contentType?: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /** Absolute or logical URI for logging (not necessarily public). */
  resolveUri(key: string): string;
  openReadStream(key: string): Promise<Readable>;
}

/** Local filesystem storage for development / single-node deploy. */
export class LocalReportStorage implements ReportStorage {
  constructor(private readonly rootDir: string) {}

  private abs(key: string): string {
    const safe = key.replace(/\\/g, "/").replace(/\.\./g, "").replace(/^\/+/, "");
    return path.join(this.rootDir, safe);
  }

  async put(key: string, data: Buffer): Promise<string> {
    const full = this.abs(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
    return key;
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.abs(key));
  }

  async exists(key: string): Promise<boolean> {
    return existsSync(this.abs(key));
  }

  resolveUri(key: string): string {
    return `file://${this.abs(key).replace(/\\/g, "/")}`;
  }

  async openReadStream(key: string): Promise<Readable> {
    return createReadStream(this.abs(key));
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
  const root = process.env.REPORT_STORAGE_DIR ?? path.resolve(process.cwd(), ".data", "reports");
  return new LocalReportStorage(root);
}
