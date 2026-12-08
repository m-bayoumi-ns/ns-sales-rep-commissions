import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

/**
 * Every data file lives on the own data server (ns-db.bayoumi.dev, S3 API): sales, customers,
 * traffic, targets, settings sheets, offers, comments, audits … Supabase is only for sign-in,
 * users and permissions. Settings: DATA_S3_ENDPOINT, DATA_S3_ACCESS_KEY, DATA_S3_SECRET_KEY
 * (+ DATA_S3_BUCKET, DATA_S3_REGION). Same module in every ns-* app.
 */
const env = (name: string, fallback = "") => (process.env[name] ?? "").trim() || fallback;

export function dataServerConfigured() {
  return Boolean(env("DATA_S3_ENDPOINT") && env("DATA_S3_ACCESS_KEY") && env("DATA_S3_SECRET_KEY"));
}

let client: S3Client | null = null;

/** The S3 client and bucket of the data server. Throws a clear error when the settings are missing. */
export function dataServer(): { s3: S3Client; bucket: string } {
  if (!dataServerConfigured()) throw new Error("The data server is not configured (DATA_S3_* settings).");
  client ??= new S3Client({
    endpoint: env("DATA_S3_ENDPOINT"),
    region: env("DATA_S3_REGION", "us-east-1"),
    forcePathStyle: true,
    credentials: { accessKeyId: env("DATA_S3_ACCESS_KEY"), secretAccessKey: env("DATA_S3_SECRET_KEY") },
    // Files uploaded in parts come back with a checksum of the parts that never matches the whole file:
    // check it only where S3 requires it.
    responseChecksumValidation: "WHEN_REQUIRED",
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  return { s3: client, bucket: env("DATA_S3_BUCKET", "naguib-selim-db") };
}

export type DataObject = { key: string; name: string; size: number; etag: string; lastModified: Date | null };

/** Every file under a prefix (e.g. "Order Comment/"), sorted by key. */
export async function listFiles(prefix: string): Promise<DataObject[]> {
  const { s3, bucket } = dataServer();
  const out: DataObject[] = [];
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
    for (const o of page.Contents ?? []) {
      if (!o.Key || o.Key.endsWith("/") || o.Key.endsWith(".emptyFolderPlaceholder")) continue;
      out.push({
        key: o.Key,
        name: o.Key.slice(o.Key.lastIndexOf("/") + 1),
        size: o.Size ?? 0,
        etag: (o.ETag ?? "").replaceAll('"', ""),
        lastModified: o.LastModified ?? null,
      });
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

function isMissing(error: unknown) {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === "NoSuchKey" || e?.name === "NotFound" || e?.$metadata?.httpStatusCode === 404;
}

/** The file's bytes, or null when it doesn't exist. */
export async function readFile(key: string): Promise<Uint8Array | null> {
  const { s3, bucket } = dataServer();
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    return res.Body ? await res.Body.transformToByteArray() : new Uint8Array();
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function readText(key: string): Promise<string | null> {
  const bytes = await readFile(key);
  return bytes ? new TextDecoder("utf-8").decode(bytes).replace(/^﻿/, "") : null;
}

export async function readJson<T>(key: string): Promise<T | null> {
  const text = await readText(key);
  return text === null ? null : (JSON.parse(text) as T);
}

/** Creates or replaces a file. */
export async function writeFile(key: string, body: Uint8Array | string, contentType: string): Promise<void> {
  const { s3, bucket } = dataServer();
  await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: contentType }));
}

export function writeJson(key: string, value: unknown): Promise<void> {
  return writeFile(key, JSON.stringify(value, null, 2), "application/json; charset=utf-8");
}

export async function removeFiles(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const { s3, bucket } = dataServer();
  for (let i = 0; i < keys.length; i += 1000) {
    await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })) } }));
  }
}
