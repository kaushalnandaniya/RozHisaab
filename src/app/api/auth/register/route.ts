import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { attachSessionCookie, hashPassword } from '@/lib/auth';
import { provisionAccountWorkspace } from '@/lib/db/context';
import { normalizePersona } from '@/lib/persona';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawIdentifier = typeof body?.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
    const rawName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    const rawPassword = typeof body?.password === 'string' ? body.password : '';
    const startingPersona = normalizePersona(body?.startingPersona);

    if (rawIdentifier.length < 4) {
      return NextResponse.json(
        { error: 'Please enter a valid email address or mobile number (at least 4 characters).' },
        { status: 400 }
      );
    }
    if (rawName.length < 2) {
      return NextResponse.json(
        { error: 'Please enter your display name (at least 2 characters).' },
        { status: 400 }
      );
    }
    if (rawPassword.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters long.' },
        { status: 400 }
      );
    }

    const existing = await prisma.account.findUnique({ where: { identifier: rawIdentifier } });
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email or phone already exists. Please sign in instead.' },
        { status: 409 }
      );
    }

    const account = await prisma.account.create({
      data: {
        identifier: rawIdentifier,
        displayName: rawName,
        passwordHash: hashPassword(rawPassword),
      },
    });

    const session = await provisionAccountWorkspace(
      {
        id: account.id,
        displayName: account.displayName,
      },
      startingPersona
    );

    const res = NextResponse.json(
      {
        success: true,
        account: {
          id: account.id,
          identifier: account.identifier,
          displayName: account.displayName,
        },
        activePersona: session.activePersona,
      },
      { status: 201 }
    );
    attachSessionCookie(res, account.id, req);
    return res;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create account';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
