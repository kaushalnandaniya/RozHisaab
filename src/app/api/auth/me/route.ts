import { NextResponse } from 'next/server';
import { getWorkspaceSession } from '@/lib/db/context';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    return NextResponse.json({
      authenticated: Boolean(session.account),
      account: session.account,
      activePersona: session.activePersona,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to check auth session';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
