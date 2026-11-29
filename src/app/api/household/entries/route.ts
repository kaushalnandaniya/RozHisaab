import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveHousehold } from '@/lib/db/context';
import { isValidISODate, isValidMonth, monthRange, todayISO } from '@/lib/dates';

export async function GET(req: NextRequest) {
  try {
    const { household } = await getActiveHousehold();
    const date = req.nextUrl.searchParams.get('date');
    const month = req.nextUrl.searchParams.get('month');
    const vendorId = req.nextUrl.searchParams.get('vendorId');

    const where: Record<string, unknown> = { householdId: household.id };
    if (date && isValidISODate(date)) {
      where.entryDate = date;
    } else if (month && isValidMonth(month)) {
      const { start, end } = monthRange(month);
      where.entryDate = { gte: start, lte: end };
    }
    if (vendorId) where.vendorId = vendorId;

    const entries = await prisma.doorstepEntry.findMany({
      where,
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      include: { vendor: true },
    });

    return NextResponse.json({ entries });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch entries';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      vendorId,
      vendorCategory,
      vendorName,
      quantity,
      unit,
      action = 'received',
      emptyReturned,
      itemsDetail,
      advanceAmount,
      notes,
      rawTranscript,
      loggedBy,
      batchId,
      entryDate,
    } = body;

    const resolvedDate = isValidISODate(entryDate) ? entryDate : todayISO();
    const { household, members, activeMember } = await getActiveHousehold();

    let vendor = vendorId
      ? await prisma.householdVendor.findFirst({ where: { id: vendorId, householdId: household.id } })
      : null;

    if (!vendor) {
      vendor = await prisma.householdVendor.findFirst({
        where: { householdId: household.id, category: vendorCategory || 'custom' },
      });
    }

    if (!vendor) {
      vendor = await prisma.householdVendor.create({
        data: {
          householdId: household.id,
          category: vendorCategory || 'custom',
          displayName: vendorName || 'Other Vendor',
          unit: unit || 'units',
          unitRate: 50,
          icon: '📦',
        },
      });
    }

    const parsedQty = Number(quantity) || 0;
    const parsedEmpty = Number(emptyReturned) || 0;
    const parsedAdvance = Number(advanceAmount) || (action === 'advance' ? parsedQty : 0);

    let calculatedAmount = 0;
    let storedQty = parsedQty;
    let storedUnit = unit || vendor.unit;

    if (action === 'advance') {
      calculatedAmount = Math.max(0, parsedAdvance);
      storedQty = 1;
      storedUnit = 'rupees';
    } else if (action === 'received' || action === 'given') {
      calculatedAmount = Math.max(0, parsedQty) * (vendor.unitRate || 0);
    }

    const metadataObj: Record<string, unknown> = {};
    if (parsedEmpty > 0) metadataObj.emptyReturned = parsedEmpty;
    if (itemsDetail) metadataObj.items = itemsDetail;
    if (notes) metadataObj.notes = notes;
    if (action === 'advance' && calculatedAmount > 0) metadataObj.advanceAmount = calculatedAmount;

    const resolvedLoggedBy =
      typeof loggedBy === 'string' && loggedBy.trim() ? loggedBy.trim() : activeMember.name;
    const matchedMember = members.find((m) => m.name.toLowerCase() === resolvedLoggedBy.toLowerCase());

    const entry = await prisma.$transaction(async (tx) => {
      if (vendor.category === 'water' && (action === 'received' || action === 'returned')) {
        const delivered = action === 'received' ? Math.max(0, parsedQty) : 0;
        const returned = parsedEmpty > 0 ? parsedEmpty : action === 'returned' ? Math.max(0, parsedQty) : 0;
        const netJarChange = Math.round(delivered - returned);

        if (netJarChange !== 0) {
          await tx.householdVendor.update({
            where: { id: vendor.id },
            data: { jarDepositBalance: Math.max(0, vendor.jarDepositBalance + netJarChange) },
          });
        }
      }

      return tx.doorstepEntry.create({
        data: {
          householdId: household.id,
          vendorId: vendor.id,
          memberId: matchedMember?.id ?? activeMember.id,
          loggedBy: resolvedLoggedBy,
          batchId: typeof batchId === 'string' ? batchId : null,
          entryDate: resolvedDate,
          quantity: storedQty,
          unit: storedUnit,
          action,
          metadata: JSON.stringify(metadataObj),
          amountCalculated: calculatedAmount,
          rawTranscript: rawTranscript || '',
        },
        include: { vendor: true },
      });
    });

    return NextResponse.json({ success: true, entry });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create entry';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { household } = await getActiveHousehold();
    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get('id');
    const idsParam = searchParams.get('ids');
    const batchIdParam = searchParams.get('batchId');

    const targetIds = idsParam
      ? idsParam.split(',').map((s) => s.trim()).filter(Boolean)
      : idParam
      ? [idParam]
      : [];

    if (targetIds.length === 0 && !batchIdParam) {
      return NextResponse.json({ error: 'Missing entry id, ids, or batchId' }, { status: 400 });
    }

    const deletedIds: string[] = [];

    await prisma.$transaction(async (tx) => {
      const existingEntries = await tx.doorstepEntry.findMany({
        where: batchIdParam
          ? { householdId: household.id, batchId: batchIdParam }
          : { householdId: household.id, id: { in: targetIds } },
        include: { vendor: true },
      });

      const jarDeltas = new Map<string, number>();

      for (const existing of existingEntries) {
        if (existing.vendor.category === 'water' && (existing.action === 'received' || existing.action === 'returned')) {
          let empty = 0;
          if (existing.metadata) {
            try {
              empty = Number(JSON.parse(existing.metadata).emptyReturned) || 0;
            } catch {
              empty = 0;
            }
          }
          const delivered = existing.action === 'received' ? existing.quantity : 0;
          const returned = empty > 0 ? empty : existing.action === 'returned' ? existing.quantity : 0;
          const netChange = Math.round(delivered - returned);
          jarDeltas.set(existing.vendorId, (jarDeltas.get(existing.vendorId) || 0) + netChange);
        }

        await tx.doorstepEntry.delete({ where: { id: existing.id } });
        deletedIds.push(existing.id);
      }

      for (const [vId, totalDelta] of jarDeltas.entries()) {
        if (totalDelta === 0) continue;
        const v = await tx.householdVendor.findUnique({ where: { id: vId } });
        if (v) {
          await tx.householdVendor.update({
            where: { id: vId },
            data: { jarDepositBalance: Math.max(0, v.jarDepositBalance - totalDelta) },
          });
        }
      }
    });

    return NextResponse.json({ success: true, deletedId: deletedIds[0] || null, deletedIds });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete entry';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
