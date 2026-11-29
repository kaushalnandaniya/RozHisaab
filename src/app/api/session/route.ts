import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getWorkspaceSession } from '@/lib/db/context';
import { normalizePersona } from '@/lib/persona';

export async function GET() {
  try {
    const session = await getWorkspaceSession();
    return NextResponse.json({ session });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load session';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const session = await getWorkspaceSession();

    const data: Record<string, unknown> = {};
    if (body.activePersona !== undefined) {
      data.activePersona = normalizePersona(body.activePersona);
    }
    if (typeof body.activeHouseholdId === 'string') {
      data.activeHouseholdId = body.activeHouseholdId;
    }
    if (typeof body.activeVendorBizId === 'string') {
      data.activeVendorBizId = body.activeVendorBizId;
    }
    if (typeof body.activeRouteId === 'string') {
      data.activeRouteId = body.activeRouteId;
    }
    if (typeof body.language === 'string' && body.language.trim()) {
      data.language = body.language.trim();
    }

    const updated = await prisma.workspaceSession.update({
      where: { id: session.id },
      data,
    });

    return NextResponse.json({ success: true, session: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update session';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
