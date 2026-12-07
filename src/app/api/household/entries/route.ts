import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getActiveHousehold, getErrorStatus } from '@/lib/db/context';
import { isValidISODate, isValidMonth, monthRange, shiftISODate, todayISO } from '@/lib/dates';

function computeWaterJarDelta(
  category: string,
  action: string,
  quantity: number,
  emptyReturned: number
): number {
  if (category !== 'water' || (action !== 'received' && action !== 'returned')) return 0;
  const delivered = action === 'received' ? Math.max(0, quantity) : 0;
  const returned = emptyReturned > 0 ? emptyReturned : action === 'returned' ? Math.max(0, quantity) : 0;
  return Math.round(delivered - returned);
}

function parseMeta(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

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
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      mode,
      sourceDate,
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

    // 1-Tap "Repeat Yesterday" (or repeat any sourceDate) atomically with shared batchId!
    if (mode === 'repeat_date') {
      const resolvedSource = isValidISODate(sourceDate) ? sourceDate : shiftISODate(resolvedDate, -1);
      const sourceEntries = await prisma.doorstepEntry.findMany({
        where: {
          householdId: household.id,
          entryDate: resolvedSource,
          action: { in: ['received', 'given'] },
        },
        include: { vendor: true },
        orderBy: { createdAt: 'asc' },
      });

      if (sourceEntries.length === 0) {
        return NextResponse.json(
          { error: 'No regular deliveries found on the previous day to repeat.' },
          { status: 404 }
        );
      }

      const repeatBatchId = randomUUID();
      const resolvedLoggedBy =
        typeof loggedBy === 'string' && loggedBy.trim() ? loggedBy.trim() : activeMember.name;
      const matchedMember = members.find((m) => m.name.toLowerCase() === resolvedLoggedBy.toLowerCase());

      const createdEntries = await prisma.$transaction(async (tx) => {
        const created = [];
        for (const src of sourceEntries) {
          const srcMeta = parseMeta(src.metadata);
          const empty = Number(srcMeta.emptyReturned) || 0;
          const amount = Math.max(0, src.quantity) * (src.vendor.unitRate || 0);
          const netJarChange = computeWaterJarDelta(src.vendor.category, src.action, src.quantity, empty);

          if (netJarChange !== 0) {
            const freshVendor = await tx.householdVendor.findUnique({ where: { id: src.vendorId } });
            if (freshVendor) {
              await tx.householdVendor.update({
                where: { id: freshVendor.id },
                data: { jarDepositBalance: Math.max(0, freshVendor.jarDepositBalance + netJarChange) },
              });
            }
          }

          const entry = await tx.doorstepEntry.create({
            data: {
              householdId: household.id,
              vendorId: src.vendorId,
              memberId: matchedMember?.id ?? activeMember.id,
              loggedBy: resolvedLoggedBy,
              batchId: repeatBatchId,
              entryDate: resolvedDate,
              quantity: src.quantity,
              unit: src.unit,
              action: src.action,
              metadata: JSON.stringify({
                ...(empty > 0 ? { emptyReturned: empty } : {}),
                notes: `Repeated from ${resolvedSource}`,
              }),
              amountCalculated: amount,
              rawTranscript: `Repeated from ${resolvedSource}`,
            },
            include: { vendor: true },
          });
          created.push(entry);
        }
        return created;
      });

      return NextResponse.json({
        success: true,
        batchId: repeatBatchId,
        count: createdEntries.length,
        entries: createdEntries,
      });
    }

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
    const parsedEmpty = Math.max(0, Number(emptyReturned) || 0);
    const parsedAdvance = Number(advanceAmount) || (action === 'advance' ? parsedQty : 0);

    let calculatedAmount = 0;
    let storedQty = Math.max(0, parsedQty);
    let storedUnit = unit || vendor.unit;

    if (action === 'advance') {
      calculatedAmount = Math.max(0, parsedAdvance);
      storedQty = 1;
      storedUnit = 'rupees';
    } else if (action === 'received' || action === 'given') {
      calculatedAmount = Math.max(0, parsedQty) * (vendor.unitRate || 0);
    } else if (action === 'absent' || action === 'skipped') {
      storedQty = 0;
      calculatedAmount = 0;
    }

    const metadataObj: Record<string, unknown> = {};
    if (parsedEmpty > 0) metadataObj.emptyReturned = parsedEmpty;
    if (itemsDetail) metadataObj.items = itemsDetail;
    if (typeof notes === 'string' && notes.trim()) metadataObj.notes = notes.trim();
    if (action === 'advance' && calculatedAmount > 0) metadataObj.advanceAmount = calculatedAmount;

    const resolvedLoggedBy =
      typeof loggedBy === 'string' && loggedBy.trim() ? loggedBy.trim() : activeMember.name;
    const matchedMember = members.find((m) => m.name.toLowerCase() === resolvedLoggedBy.toLowerCase());

    const entry = await prisma.$transaction(async (tx) => {
      const netJarChange = computeWaterJarDelta(vendor.category, action, storedQty, parsedEmpty);
      if (netJarChange !== 0) {
        await tx.householdVendor.update({
          where: { id: vendor.id },
          data: { jarDepositBalance: Math.max(0, vendor.jarDepositBalance + netJarChange) },
        });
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
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

/**
 * Edit an existing Household DoorstepEntry atomically, reconciling exact water jar balance deltas.
 */
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, vendorId, quantity, action, emptyReturned, advanceAmount, notes, entryDate } = body || {};

    if (typeof id !== 'string' || !id.trim()) {
      return NextResponse.json({ error: 'Missing entry id' }, { status: 400 });
    }

    const { household } = await getActiveHousehold();

    const existing = await prisma.doorstepEntry.findFirst({
      where: { id, householdId: household.id },
      include: { vendor: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Entry not found' }, { status: 404 });
    }

    const targetVendor =
      typeof vendorId === 'string' && vendorId && vendorId !== existing.vendorId
        ? await prisma.householdVendor.findFirst({ where: { id: vendorId, householdId: household.id } })
        : existing.vendor;

    if (!targetVendor) {
      return NextResponse.json({ error: 'Target vendor not found' }, { status: 404 });
    }

    const prevMeta = parseMeta(existing.metadata);
    const prevEmpty = Number(prevMeta.emptyReturned) || 0;
    const prevJarDelta = computeWaterJarDelta(existing.vendor.category, existing.action, existing.quantity, prevEmpty);

    const nextAction = typeof action === 'string' && action.trim() ? action.trim() : existing.action;
    const nextDate = entryDate && isValidISODate(entryDate) ? entryDate : existing.entryDate;
    const rawQty = quantity !== undefined ? Number(quantity) : existing.quantity;
    const nextEmpty = emptyReturned !== undefined ? Math.max(0, Number(emptyReturned) || 0) : prevEmpty;
    const parsedAdvance =
      advanceAmount !== undefined
        ? Math.max(0, Number(advanceAmount) || 0)
        : nextAction === 'advance'
        ? Math.max(0, rawQty || existing.amountCalculated)
        : 0;

    let nextQty = Math.max(0, Number.isFinite(rawQty) ? rawQty : 0);
    let nextUnit = targetVendor.unit;
    let nextAmount = 0;

    if (nextAction === 'advance') {
      nextAmount = parsedAdvance;
      nextQty = 1;
      nextUnit = 'rupees';
    } else if (nextAction === 'received' || nextAction === 'given') {
      nextAmount = nextQty * (targetVendor.unitRate || 0);
    } else if (nextAction === 'absent' || nextAction === 'skipped') {
      nextQty = 0;
      nextAmount = 0;
    } else if (nextAction === 'returned') {
      nextAmount = 0;
    }

    const nextJarDelta = computeWaterJarDelta(targetVendor.category, nextAction, nextQty, nextEmpty);

    const nextMeta: Record<string, unknown> = { ...prevMeta };
    if (nextEmpty > 0) nextMeta.emptyReturned = nextEmpty;
    else delete nextMeta.emptyReturned;

    if (notes !== undefined) {
      if (typeof notes === 'string' && notes.trim()) nextMeta.notes = notes.trim();
      else delete nextMeta.notes;
    }
    if (nextAction === 'advance' && nextAmount > 0) nextMeta.advanceAmount = nextAmount;
    else delete nextMeta.advanceAmount;

    const updated = await prisma.$transaction(async (tx) => {
      if (existing.vendorId === targetVendor.id) {
        const diff = nextJarDelta - prevJarDelta;
        if (diff !== 0) {
          const fresh = await tx.householdVendor.findUnique({ where: { id: targetVendor.id } });
          if (fresh) {
            await tx.householdVendor.update({
              where: { id: fresh.id },
              data: { jarDepositBalance: Math.max(0, fresh.jarDepositBalance + diff) },
            });
          }
        }
      } else {
        if (prevJarDelta !== 0) {
          const oldV = await tx.householdVendor.findUnique({ where: { id: existing.vendorId } });
          if (oldV) {
            await tx.householdVendor.update({
              where: { id: oldV.id },
              data: { jarDepositBalance: Math.max(0, oldV.jarDepositBalance - prevJarDelta) },
            });
          }
        }
        if (nextJarDelta !== 0) {
          const newV = await tx.householdVendor.findUnique({ where: { id: targetVendor.id } });
          if (newV) {
            await tx.householdVendor.update({
              where: { id: newV.id },
              data: { jarDepositBalance: Math.max(0, newV.jarDepositBalance + nextJarDelta) },
            });
          }
        }
      }

      return tx.doorstepEntry.update({
        where: { id: existing.id },
        data: {
          vendorId: targetVendor.id,
          entryDate: nextDate,
          quantity: nextQty,
          unit: nextUnit,
          action: nextAction,
          amountCalculated: nextAmount,
          metadata: JSON.stringify(nextMeta),
        },
        include: { vendor: true },
      });
    });

    return NextResponse.json({ success: true, entry: updated });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update entry';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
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
        const empty = Number(parseMeta(existing.metadata).emptyReturned) || 0;
        const netChange = computeWaterJarDelta(existing.vendor.category, existing.action, existing.quantity, empty);
        if (netChange !== 0) {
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
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
