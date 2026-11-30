import { NextResponse } from 'next/server';
import { isDemoModeActive } from '@/lib/auth';
import { getWorkspaceSession } from '@/lib/db/context';

export async function GET() {
  try {
    const [session, demoMode] = await Promise.all([getWorkspaceSession(), isDemoModeActive()]);
    return NextResponse.json({
      authenticated: Boolean(session.account),
      demoMode: !session.account && demoMode,
      account: session.account,
      activePersona: session.activePersona,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to check auth session';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
