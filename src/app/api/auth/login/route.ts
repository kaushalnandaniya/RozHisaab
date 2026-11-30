import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { attachSessionCookie, verifyPassword } from '@/lib/auth';
import { provisionAccountWorkspace } from '@/lib/db/context';
import { normalizePersona } from '@/lib/persona';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawIdentifier = typeof body?.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';

    if (!rawIdentifier || !rawPassword) {
      return NextResponse.json({ error: 'Please enter both email/mobile and password.' }, { status: 400 });
    }

    const account = await prisma.account.findUnique({
      where: { identifier: rawIdentifier },
      include: { session: true },
    });

    if (!account || !verifyPassword(rawPassword, account.passwordHash)) {
      return NextResponse.json({ error: 'Invalid email/mobile or password.' }, { status: 401 });
    }

    const session = account.session || (await provisionAccountWorkspace(account));

    const res = NextResponse.json({
      success: true,
      account: {
        id: account.id,
        identifier: account.identifier,
        displayName: account.displayName,
      },
      activePersona: normalizePersona(session.activePersona),
    });
    attachSessionCookie(res, account.id, req);
    return res;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to sign in';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
