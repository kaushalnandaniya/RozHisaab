import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { attachDemoCookie } from '@/lib/auth';
import { normalizePersona } from '@/lib/persona';

/**
 * Explicitly enables Live Demo Mode (`rozhisaab_demo=1` HTTP-only cookie)
 * and sets the demo workspace persona (`household` or `vendor`).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const persona = normalizePersona(body?.persona);

    await prisma.workspaceSession.upsert({
      where: { id: 'default-session' },
      update: { activePersona: persona },
      create: {
        id: 'default-session',
        activePersona: persona,
        language: 'hi',
      },
    });

    const redirectTo = persona === 'vendor' ? '/vendor' : '/household';
    const res = NextResponse.json({
      success: true,
      mode: 'demo',
      activePersona: persona,
      redirectTo,
    });
    attachDemoCookie(res, req);
    return res;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to start demo workspace';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
