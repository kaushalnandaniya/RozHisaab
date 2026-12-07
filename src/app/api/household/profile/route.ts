import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { DEFAULT_HOUSEHOLD_VENDORS, getActiveHousehold, getErrorStatus, getWorkspaceSession } from '@/lib/db/context';

export async function GET() {
  try {
    const { session, household, members, activeMember } = await getActiveHousehold();
    return NextResponse.json({
      account: session.account,
      household: {
        id: household.id,
        name: household.name,
        syncCode: household.syncCode,
      },
      members,
      activeMember,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch household profile';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      name,
      syncCode,
      joinSyncCode,
      activeMemberId,
      activeMemberName,
      addMemberName,
      removeMemberId,
      selectedServices,
    } = body;

    const session = await getWorkspaceSession();
    let { household } = await getActiveHousehold();

    // 1. Optional: Join an existing household by syncCode (real multi-household sync!)
    if (typeof joinSyncCode === 'string' && joinSyncCode.trim()) {
      const code = joinSyncCode.trim().toUpperCase();
      const target = await prisma.household.findUnique({ where: { syncCode: code } });
      if (!target) {
        return NextResponse.json({ error: `Household code "${code}" not found.` }, { status: 404 });
      }
      await prisma.workspaceSession.update({
        where: { id: session.id },
        data: { activeHouseholdId: target.id },
      });
      const joined = await getActiveHousehold();
      return NextResponse.json({
        success: true,
        account: joined.session.account,
        household: { id: joined.household.id, name: joined.household.name, syncCode: joined.household.syncCode },
        members: joined.members,
        activeMember: joined.activeMember,
      });
    }

    // 2. Update household name / syncCode
    const householdData: Record<string, string> = {};
    if (typeof name === 'string' && name.trim()) {
      householdData.name = name.trim();
    }
    if (typeof syncCode === 'string' && syncCode.trim()) {
      const normalizedCode = syncCode.trim().toUpperCase();
      if (normalizedCode !== household.syncCode) {
        const clash = await prisma.household.findUnique({ where: { syncCode: normalizedCode } });
        if (clash && clash.id !== household.id) {
          // Switch to that existing household rather than crashing on unique constraint
          await prisma.workspaceSession.update({
            where: { id: session.id },
            data: { activeHouseholdId: clash.id },
          });
          household = (await getActiveHousehold()).household;
        } else {
          householdData.syncCode = normalizedCode;
        }
      }
    }

    if (Object.keys(householdData).length > 0) {
      await prisma.household.update({
        where: { id: household.id },
        data: householdData,
      });
    }

    // 3. Add a persisted FamilyMember
    if (typeof addMemberName === 'string' && addMemberName.trim()) {
      const memberName = addMemberName.trim();
      await prisma.familyMember.upsert({
        where: { householdId_name: { householdId: household.id, name: memberName } },
        update: {},
        create: { householdId: household.id, name: memberName, isActive: false },
      });
    }

    // 4. Remove a FamilyMember (keep at least 1 member)
    if (typeof removeMemberId === 'string' && removeMemberId.trim()) {
      const count = await prisma.familyMember.count({ where: { householdId: household.id } });
      if (count > 1) {
        await prisma.familyMember.deleteMany({
          where: { id: removeMemberId, householdId: household.id },
        });
      }
    }

    // 5. Switch active FamilyMember (by ID or Name)
    if (typeof activeMemberId === 'string' && activeMemberId.trim()) {
      const targetMember = await prisma.familyMember.findFirst({
        where: { id: activeMemberId, householdId: household.id },
      });
      if (targetMember) {
        await prisma.$transaction([
          prisma.familyMember.updateMany({ where: { householdId: household.id }, data: { isActive: false } }),
          prisma.familyMember.update({ where: { id: targetMember.id }, data: { isActive: true } }),
        ]);
      }
    } else if (typeof activeMemberName === 'string' && activeMemberName.trim()) {
      const cleanName = activeMemberName.trim();
      const member = await prisma.familyMember.upsert({
        where: { householdId_name: { householdId: household.id, name: cleanName } },
        update: {},
        create: { householdId: household.id, name: cleanName, isActive: true },
      });
      await prisma.$transaction([
        prisma.familyMember.updateMany({ where: { householdId: household.id }, data: { isActive: false } }),
        prisma.familyMember.update({ where: { id: member.id }, data: { isActive: true } }),
      ]);
    }

    // 6. Sync selected household services from onboarding
    if (Array.isArray(selectedServices) && selectedServices.length > 0) {
      const existingVendors = await prisma.householdVendor.findMany({ where: { householdId: household.id } });
      const existingCats = new Set(existingVendors.map((v) => v.category));
      for (const cat of selectedServices) {
        if (typeof cat === 'string' && DEFAULT_HOUSEHOLD_VENDORS[cat] && !existingCats.has(cat)) {
          const def = DEFAULT_HOUSEHOLD_VENDORS[cat];
          await prisma.householdVendor.create({
            data: {
              householdId: household.id,
              category: cat,
              displayName: def.displayName,
              unit: def.unit,
              unitRate: def.unitRate,
              jarDepositBalance: def.jarDepositBalance ?? 0,
              vendorPhone: def.vendorPhone ?? null,
              icon: def.icon,
              color: def.color,
            },
          });
        }
      }
    }

    const refreshed = await getActiveHousehold();
    return NextResponse.json({
      success: true,
      account: refreshed.session.account,
      household: {
        id: refreshed.household.id,
        name: refreshed.household.name,
        syncCode: refreshed.household.syncCode,
      },
      members: refreshed.members,
      activeMember: refreshed.activeMember,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update household profile';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
