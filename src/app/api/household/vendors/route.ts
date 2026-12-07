import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveHousehold, getErrorStatus } from '@/lib/db/context';
import { computeHouseholdVendorSummary } from '@/lib/ledger/calculator';
import { isValidMonth, monthRange } from '@/lib/dates';

export async function GET(req: NextRequest) {
  try {
    const { household } = await getActiveHousehold();
    const month = req.nextUrl.searchParams.get('month');
    const validMonth = month && isValidMonth(month) ? month : null;

    const entryWhere = validMonth
      ? (() => {
          const { start, end } = monthRange(validMonth);
          return { entryDate: { gte: start, lte: end } };
        })()
      : undefined;

    const vendors = await prisma.householdVendor.findMany({
      where: { householdId: household.id },
      orderBy: { createdAt: 'asc' },
      include: {
        entries: {
          where: entryWhere,
          orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
        },
        payments: {
          where: validMonth ? { month: validMonth } : undefined,
          orderBy: { paidAt: 'desc' },
        },
      },
    });

    const enriched = vendors.map((v) => ({
      ...v,
      summary: computeHouseholdVendorSummary(v.entries, v.payments, v.unit),
    }));

    return NextResponse.json({ vendors: enriched });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch household vendors';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { displayName, category, unit, unitRate, vendorPhone, icon, color } = body;
    const { household } = await getActiveHousehold();

    const parsedRate = unitRate !== undefined ? parseFloat(unitRate) : 50;

    const vendor = await prisma.householdVendor.create({
      data: {
        householdId: household.id,
        category: category || 'custom',
        displayName: (displayName || 'New Vendor').trim(),
        unit: unit || 'units',
        unitRate: Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : 50,
        vendorPhone: vendorPhone?.trim() || null,
        icon: icon || '🏷️',
        color: color || '#3B82F6',
      },
    });

    return NextResponse.json({ success: true, vendor });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create vendor';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, displayName, unitRate, vendorPhone, jarDepositBalance } = body;

    if (!id) return NextResponse.json({ error: 'Missing vendor id' }, { status: 400 });
    const { household } = await getActiveHousehold();

    const existing = await prisma.householdVendor.findFirst({ where: { id, householdId: household.id } });
    if (!existing) return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });

    const parsedRate = unitRate !== undefined ? parseFloat(unitRate) : undefined;
    const parsedJars = jarDepositBalance !== undefined ? parseInt(jarDepositBalance, 10) : undefined;

    const updated = await prisma.householdVendor.update({
      where: { id },
      data: {
        displayName: displayName !== undefined ? String(displayName).trim() : undefined,
        unitRate: parsedRate !== undefined && Number.isFinite(parsedRate) ? Math.max(0, parsedRate) : undefined,
        vendorPhone: vendorPhone !== undefined ? String(vendorPhone).trim() || null : undefined,
        jarDepositBalance: parsedJars !== undefined && Number.isFinite(parsedJars) ? Math.max(0, parsedJars) : undefined,
      },
    });

    return NextResponse.json({ success: true, vendor: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update vendor';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing vendor id' }, { status: 400 });
    const { household } = await getActiveHousehold();

    const existing = await prisma.householdVendor.findFirst({ where: { id, householdId: household.id } });
    if (!existing) return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });

    await prisma.householdVendor.delete({ where: { id } });
    return NextResponse.json({ success: true, message: 'Vendor deleted' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete vendor';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
