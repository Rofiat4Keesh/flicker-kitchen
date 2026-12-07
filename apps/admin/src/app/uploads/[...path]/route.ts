import { serveUpload } from '@flicker/db/storage';

// Serves uploaded images at /admin/uploads/... for previews inside the Admin Portal.
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return serveUpload((await params).path);
}
