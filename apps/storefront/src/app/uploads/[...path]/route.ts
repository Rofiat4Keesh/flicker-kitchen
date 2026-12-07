import { serveUpload } from '@flicker/db/storage';

// Serves product images uploaded through the Admin Portal from the shared UPLOAD_DIR volume.
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return serveUpload((await params).path);
}
