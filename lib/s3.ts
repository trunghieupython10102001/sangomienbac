import { promises as fs } from 'fs';
import path from 'path';

/**
 * Local-filesystem object storage.
 *
 * This module used to talk to AWS S3; it now reads and writes files on disk so
 * the site has no external storage dependency. The exported function names are
 * kept (`uploadToS3`, `getObjectJson`, `publicUrl`) so callers did not change.
 *
 * Env contract:
 *   MEDIA_DIR          absolute path of the data directory that holds uploaded
 *                      media and the site-content JSON. MUST live outside the
 *                      deploy directory so a redeploy (rsync --delete) never
 *                      wipes uploads. Defaults to `<cwd>/data` for local dev.
 *   MEDIA_URL_PREFIX   URL path under which stored objects are served.
 *                      Defaults to `/media-files`. A request to
 *                      `<prefix>/<key>` returns the object at `<MEDIA_DIR>/<key>`
 *                      (served by nginx in production, or by the
 *                      app/media-files/[...key] route in dev / as a fallback).
 */

function getRoot(): string {
  const dir = process.env.MEDIA_DIR;
  return dir && dir.trim() ? dir : path.join(process.cwd(), 'data');
}

function getPrefix(): string {
  const p = process.env.MEDIA_URL_PREFIX?.replace(/\/$/, '');
  return p || '/media-files';
}

/**
 * Resolve a storage key to an absolute path inside the data root, rejecting any
 * key that would escape it (defense against path traversal).
 */
function resolveKey(key: string): string {
  const clean = key.replace(/^\/+/, '');
  const root = path.resolve(getRoot());
  const full = path.resolve(root, clean);
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return full;
}

/** Build the stable public URL for a stored object key. */
export function publicUrl(key: string): string {
  const clean = key.replace(/^\/+/, '');
  const encoded = clean.split('/').map(encodeURIComponent).join('/');
  return `${getPrefix()}/${encoded}`;
}

/** Write a body under `key` on disk and return its public URL. */
export async function uploadToS3(
  key: string,
  body: Buffer | Uint8Array | string | Blob,
  _contentType?: string
): Promise<string> {
  // Normalise the various accepted body types to something writable. A web
  // File/Blob (as sent by the upload route) must be read into a Buffer first.
  let payload: Buffer | Uint8Array | string;
  if (typeof body === 'string' || body instanceof Buffer || body instanceof Uint8Array) {
    payload = body;
  } else {
    payload = Buffer.from(await body.arrayBuffer());
  }

  const full = resolveKey(key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, payload);
  return publicUrl(key);
}

/** Read and JSON-parse a stored object. Returns null on miss or any error. */
export async function getObjectJson<T>(key: string): Promise<T | null> {
  try {
    const full = resolveKey(key);
    const text = await fs.readFile(full, 'utf-8');
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
