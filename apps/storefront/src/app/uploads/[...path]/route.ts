import { detectImageType, resolveUploadPath, serveUpload } from '@flicker/db/storage';

/**
 * Serves product images uploaded through the Admin Portal.
 *
 * 1. From the Storefront's own UPLOAD_DIR (the shared volume, the recommended set-up).
 * 2. If the file is not there (for example the Storefront and Admin services do not share a volume
 *    on the host), it is fetched server-side from the Admin service, which wrote it, at
 *    ADMIN_INTERNAL_URL/admin/uploads/... Only validated paths are requested and only real images
 *    (checked by their bytes) are passed on, so this cannot be used to reach other admin URLs.
 */
const MAX_BYTES = 10 * 1024 * 1024;

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const segments = (await params).path;
  const local = await serveUpload(segments);
  if (local.status !== 404 || !resolveUploadPath(segments)) return local;
  // Never chain: a request that already came from a fallback is answered from disk only.
  if (req.headers.get('x-flicker-upload-fallback')) return local;
  const base = (process.env.ADMIN_INTERNAL_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/admin/uploads/${segments.map(encodeURIComponent).join('/')}`, {
      headers: { 'x-flicker-upload-fallback': '1' },
      signal: AbortSignal.timeout(8000),
      redirect: 'error',
    });
    if (!res.ok) return local;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const type = bytes.length <= MAX_BYTES ? detectImageType(bytes) : null;
    if (!type) return local;
    return new Response(bytes, {
      status: 200,
      headers: {
        'Content-Type': type.mime,
        'Content-Length': String(bytes.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'",
        'X-Flicker-Upload-Source': 'admin',
      },
    });
  } catch {
    return local;
  }
}
