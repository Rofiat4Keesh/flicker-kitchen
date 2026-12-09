import { NextResponse, type NextRequest } from 'next/server';
import { automationAuthorised, runAutomation } from '@/server/automation';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

let running = false;

/** Scheduled job (Coolify scheduled task). Bearer AUTOMATION_SECRET; never approves or submits supplier orders. */
export async function POST(req: NextRequest) {
  if (!automationAuthorised(req.headers.get('authorization'))) return NextResponse.json({ error: 'Not authorised.' }, { status: 401 });
  if (running) return NextResponse.json({ error: 'A run is already in progress.' }, { status: 409 });
  running = true;
  try {
    return NextResponse.json({ data: await runAutomation() });
  } finally {
    running = false;
  }
}
