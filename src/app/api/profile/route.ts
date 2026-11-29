import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveHousehold, getActiveVendorContext, getWorkspaceSession } from '@/lib/db/context';
import { PUT as updateHouseholdProfile } from '@/app/api/household/profile/route';
import { PUT as updateVendorProfile } from '@/app/api/vendor/profile/route';
import { normalizePersona } from '@/lib/persona';

/**
 * Backwards-compatible profile adapter (`/api/profile`).
 * Aggregates read-only views from the separated `WorkspaceSession`, `Household`,
 * and `VendorBusiness` tables, and forwards mutations strictly to the respective
 * bounded-context endpoint so Household and Vendor data never mix.
 */
export async function GET() {
  try {
    const session = await getWorkspaceSession();
    const { household, members, activeMember } = await getActiveHousehold();
    const { business, activeRoute } = await getActiveVendorContext();

    return NextResponse.json({
      user: {
        id: session.id,
        name: household.name,
        role: session.activePersona,
        householdCode: household.syncCode,
        activeMemberName: activeMember.name,
        vendorBusinessName: business.businessName,
        vendorCategory: business.category,
        vendorRouteName: activeRoute.name,
        merchantUpiPhone: business.upiPhone,
        merchantRate: business.unitRate,
        availableMembers: members.map((m) => m.name),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load profile';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const session = await getWorkspaceSession();

    if (body.role !== undefined) {
      await prisma.workspaceSession.update({
        where: { id: session.id },
        data: { activePersona: normalizePersona(body.role) },
      });
    }

    if (
      body.activeMemberName !== undefined ||
      body.householdCode !== undefined ||
      body.selectedServices !== undefined
    ) {
      const hReq = new NextRequest(req.url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activeMemberName: body.activeMemberName,
          syncCode: body.householdCode,
          selectedServices: body.selectedServices,
        }),
      });
      await updateHouseholdProfile(hReq);
    }

    if (
      body.vendorBusinessName !== undefined ||
      body.vendorCategory !== undefined ||
      body.vendorRouteName !== undefined ||
      body.merchantUpiPhone !== undefined ||
      body.merchantRate !== undefined
    ) {
      const vReq = new NextRequest(req.url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: body.vendorBusinessName,
          category: body.vendorCategory,
          routeName: body.vendorRouteName,
          upiPhone: body.merchantUpiPhone,
          unitRate: body.merchantRate,
        }),
      });
      await updateVendorProfile(vReq);
    }

    const refreshed = await GET();
    const data = await refreshed.json();
    return NextResponse.json({ success: true, user: data.user });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update profile';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
