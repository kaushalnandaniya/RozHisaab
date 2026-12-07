import { NextRequest, NextResponse } from 'next/server';
import { getActiveHousehold, getActiveVendorContext, getWorkspaceSession, getErrorStatus } from '@/lib/db/context';
import { PUT as updateHouseholdProfile } from '@/app/api/household/profile/route';
import { PUT as updateVendorProfile } from '@/app/api/vendor/profile/route';
import { normalizePersona } from '@/lib/persona';

/**
 * Backwards-compatible profile adapter (`/api/profile`).
 * Strictly scoped to the session's active workspace (`household` OR `vendor`)
 * so Household and Vendor records can never mix or toggle.
 */
export async function GET() {
  try {
    const session = await getWorkspaceSession();
    if (session.activePersona === 'vendor') {
      const { business, activeRoute } = await getActiveVendorContext();
      return NextResponse.json({
        user: {
          id: session.id,
          name: business.businessName,
          role: 'vendor',
          vendorBusinessName: business.businessName,
          vendorCategory: business.category,
          vendorRouteName: activeRoute.name,
          merchantUpiPhone: business.upiPhone,
          merchantRate: business.unitRate,
        },
      });
    }

    const { household, members, activeMember } = await getActiveHousehold();
    return NextResponse.json({
      user: {
        id: session.id,
        name: household.name,
        role: 'household',
        householdCode: household.syncCode,
        activeMemberName: activeMember.name,
        availableMembers: members.map((m) => m.name),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load profile';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const session = await getWorkspaceSession();

    if (body.role !== undefined && normalizePersona(body.role) !== session.activePersona) {
      return NextResponse.json(
        { error: 'Household and Vendor workspaces are strictly separated and cannot toggle.' },
        { status: 403 }
      );
    }

    if (
      session.activePersona === 'household' &&
      (body.activeMemberName !== undefined ||
        body.householdCode !== undefined ||
        body.selectedServices !== undefined)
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
      session.activePersona === 'vendor' &&
      (body.vendorBusinessName !== undefined ||
        body.vendorCategory !== undefined ||
        body.vendorRouteName !== undefined ||
        body.merchantUpiPhone !== undefined ||
        body.merchantRate !== undefined)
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
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
