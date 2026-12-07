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
      const requested = normalizePersona(body.activePersona);
      if (requested !== session.activePersona) {
        return NextResponse.json(
          { error: 'Household and Vendor workspaces are strictly separated and cannot toggle between each other.' },
          { status: 403 }
        );
      }
    }
    if (typeof body.activeRouteId === 'string' && session.activeVendorBizId && session.activePersona === 'vendor') {
      const ownedRoute = await prisma.deliveryRoute.findFirst({
        where: { id: body.activeRouteId, businessId: session.activeVendorBizId },
      });
      if (ownedRoute) {
        data.activeRouteId = ownedRoute.id;
      }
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
