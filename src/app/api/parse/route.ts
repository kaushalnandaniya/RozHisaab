import { NextRequest } from 'next/server';
import { POST as householdVoicePost } from '@/app/api/household/voice/route';
import { POST as vendorVoicePost } from '@/app/api/vendor/voice/route';
import { normalizePersona } from '@/lib/persona';

/**
 * Backwards-compatible voice router (`/api/parse`).
 * Strictly delegates to `/api/household/voice` or `/api/vendor/voice` based on `role`.
 * New clients should call `/api/household/voice` or `/api/vendor/voice` directly.
 */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const persona = normalizePersona(body?.role);

  if (persona === 'vendor') {
    const forwardReq = new NextRequest(req.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return vendorVoicePost(forwardReq);
  }

  // Legacy /api/parse returned parsed `log_entry` items without saving (the client called /api/entries);
  // keep `autoSave: false` unless explicitly requested so legacy callers don't double-insert.
  const forwardReq = new NextRequest(req.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ autoSave: false, ...body }),
  });
  return householdVoicePost(forwardReq);
}
