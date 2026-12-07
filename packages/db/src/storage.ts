/**
 * Server-side file storage for uploaded images (e.g. product photos).
 *
 * Files are written to UPLOAD_DIR on the server's disk (a persistent volume provided by DevOps)
 * and served by both apps at `/uploads/...` (Storefront) and `/admin/uploads/...` (Admin Portal).
 *
 * Safety rules:
 *  - Every upload gets a new random file name and is written with the `wx` flag, so an existing
 *    file is never overwritten.
 *  - Only JPEG, PNG and WebP are accepted, detected from the file's bytes (not its name or the
 *    browser-provided MIME type). SVG is rejected because it can carry scripts.
 *  - Paths are validated so a request can never read or delete outside UPLOAD_DIR.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const UPLOAD_URL_PREFIX = '/uploads/';

export type ImageType = { ext: 'jpg' | 'png' | 'webp'; mime: 'image/jpeg' | 'image/png' | 'image/webp' };

const MIME_BY_EXT: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

let warnedDefaultDir = false;

/** Absolute path of the upload directory. Required in production. */
export function getUploadDir(): string {
  const configured = process.env.UPLOAD_DIR?.trim();
  if (configured) return path.resolve(configured);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('UPLOAD_DIR is not configured. Set it to a persistent volume path shared by the Storefront and Admin Portal.');
  }
  const fallback = path.join(os.tmpdir(), 'flicker-kitchen-uploads');
  if (!warnedDefaultDir) {
    warnedDefaultDir = true;
    console.warn(`[storage] UPLOAD_DIR not set; using development fallback ${fallback}`);
  }
  return fallback;
}

export function getMaxUploadBytes(): number {
  const n = Number(process.env.UPLOAD_MAX_BYTES);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 5 * 1024 * 1024;
}

/** Detects the image type from magic bytes. Returns null for anything that is not JPEG/PNG/WebP. */
export function detectImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return { ext: 'png', mime: 'image/png' };
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}

/** Resolves URL path segments (below /uploads/) to an absolute file path inside UPLOAD_DIR, or null if unsafe. */
export function resolveUploadPath(segments: string[]): string | null {
  if (segments.length === 0 || segments.length > 8) return null;
  if (!segments.every((s) => SAFE_SEGMENT.test(s) && !s.includes('..'))) return null;
  const root = getUploadDir();
  const full = path.resolve(root, ...segments);
  if (!full.startsWith(root + path.sep)) return null;
  return full;
}

/** Converts a stored public URL such as `/uploads/products/x/y.jpg` to its file path, or null if it is not a local upload. */
export function uploadUrlToPath(url: string): string | null {
  if (!url.startsWith(UPLOAD_URL_PREFIX)) return null;
  return resolveUploadPath(url.slice(UPLOAD_URL_PREFIX.length).split('/'));
}

/**
 * Saves image bytes under `<UPLOAD_DIR>/<folder...>/<random>.<ext>` and returns the public URL.
 * Never overwrites: a fresh UUID name is used and the write fails if the file already exists.
 */
export async function saveImage(folder: string[], bytes: Uint8Array): Promise<{ url: string; type: ImageType }> {
  const type = detectImageType(bytes);
  if (!type) throw new StorageError('Unsupported file type. Upload a JPEG, PNG or WebP image.');
  if (bytes.length > getMaxUploadBytes()) throw new StorageError(`Image is too large. Maximum size is ${Math.round(getMaxUploadBytes() / 1024 / 1024)} MB.`);
  const fileName = `${randomUUID()}.${type.ext}`;
  const segments = [...folder, fileName];
  const target = resolveUploadPath(segments);
  if (!target) throw new StorageError('Invalid upload location.');
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes, { flag: 'wx' });
  return { url: UPLOAD_URL_PREFIX + segments.join('/'), type };
}

/** Deletes a local upload referenced by its public URL. External URLs are ignored. Missing files are ignored. */
export async function deleteUpload(url: string): Promise<boolean> {
  const target = uploadUrlToPath(url);
  if (!target) return false;
  try {
    await unlink(target);
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw err;
  }
}

/** Builds an HTTP response for GET /uploads/<segments>. Used by both apps' route handlers. */
export async function serveUpload(segments: string[]): Promise<Response> {
  const target = resolveUploadPath(segments);
  const ext = path.extname(segments[segments.length - 1] ?? '').slice(1).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!target || !mime) return new Response('Not found', { status: 404 });
  try {
    const data = await readFile(target);
    return new Response(new Uint8Array(data), {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(data.length),
        // File names are random and never reused, so the content behind a URL never changes.
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

export class StorageError extends Error {}
