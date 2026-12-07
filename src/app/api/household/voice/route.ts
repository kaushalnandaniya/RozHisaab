import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getActiveHousehold, getErrorStatus } from '@/lib/db/context';
import { parseHouseholdWithAI } from '@/lib/ai-parser';
import { computeHouseholdVendorSummary } from '@/lib/ledger/calculator';
import { isValidISODate, monthOf, monthRange, todayISO } from '@/lib/dates';
import { formatQty, formatCategoryLabel } from '@/lib/persona';

/**
 * Dedicated Household Voice Endpoint (`/api/household/voice`).
 *
 * Strictly scoped to the Household bounded context (`Household`, `HouseholdVendor`,
 * `DoorstepEntry`, `HouseholdPayment`). Physically cannot touch any Vendor route tables.
 * Persists multi-item compound logs atomically in one `prisma.$transaction` with a shared `batchId`
 * so conversational voice undo rolls back the entire compound log in one step.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { transcript, date, loggedBy, intentHint, autoSave = true } = body || {};

    if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
      return NextResponse.json({ error: 'Missing or invalid transcript' }, { status: 400 });
    }

    const targetDate = isValidISODate(date) ? date : todayISO();
    const { household, activeMember } = await getActiveHousehold();
    const result = await parseHouseholdWithAI(
      transcript,
      typeof intentHint === 'string' ? intentHint : undefined
    );

    // =========================================================================
    // 1. ATOMIC BATCH VOICE UNDO (Household DoorstepEntry ONLY)
    // =========================================================================
    if (result.intent === 'undo_last') {
      const lastEntry = await prisma.doorstepEntry.findFirst({
        where: { householdId: household.id },
        orderBy: { createdAt: 'desc' },
        include: { vendor: true },
      });

      if (!lastEntry) {
        return NextResponse.json({
          ...result,
          success: true,
          undo: false,
          spokenResponseHindi: 'रद्द करने के लिए कोई हालिया घरेलू एंट्री नहीं मिली।',
          message: 'No recent household entry found to undo.',
        });
      }

      // If part of a compound multi-item voice log, roll back the whole batch atomically!
      const toRollback = lastEntry.batchId
        ? await prisma.doorstepEntry.findMany({
            where: { householdId: household.id, batchId: lastEntry.batchId },
            include: { vendor: true },
          })
        : [lastEntry];

      await prisma.$transaction(async (tx) => {
        const jarDeltas = new Map<string, number>();

        for (const entry of toRollback) {
          if (entry.vendor.category === 'water' && (entry.action === 'received' || entry.action === 'returned')) {
            let empty = 0;
            if (entry.metadata) {
              try {
                empty = Number(JSON.parse(entry.metadata).emptyReturned) || 0;
              } catch {
                empty = 0;
              }
            }
            const delivered = entry.action === 'received' ? entry.quantity : 0;
            const returned = empty > 0 ? empty : entry.action === 'returned' ? entry.quantity : 0;
            const delta = Math.round(delivered - returned);
            jarDeltas.set(entry.vendorId, (jarDeltas.get(entry.vendorId) || 0) + delta);
          }
          await tx.doorstepEntry.delete({ where: { id: entry.id } });
        }

        for (const [vId, delta] of jarDeltas.entries()) {
          if (delta === 0) continue;
          const v = await tx.householdVendor.findUnique({ where: { id: vId } });
          if (v) {
            await tx.householdVendor.update({
              where: { id: vId },
              data: { jarDepositBalance: Math.max(0, v.jarDepositBalance - delta) },
            });
          }
        }
      });

      const summaryLabel =
        toRollback.length === 1
          ? `${lastEntry.vendor.displayName}: ${formatQty(lastEntry.quantity)} ${lastEntry.unit}`
          : `${toRollback.length} items (${toRollback.map((e) => e.vendor.displayName).join(', ')})`;

      return NextResponse.json({
        ...result,
        success: true,
        undo: true,
        undoneType: 'household_entry',
        undoneCount: toRollback.length,
        spokenResponseHindi: `पिछली एंट्री (${summaryLabel}) रद्द कर दी गई है।`,
        message: `Undone household log: ${summaryLabel}.`,
      });
    }

    // =========================================================================
    // 2. ADD HOUSEHOLD VENDOR VIA VOICE
    // =========================================================================
    if (result.intent === 'add_vendor' && result.newVendor) {
      const existingVendors = await prisma.householdVendor.findMany({
        where: { householdId: household.id },
      });
      const targetName = result.newVendor.displayName.trim().toLowerCase();
      const existing = existingVendors.find((v) => v.displayName.trim().toLowerCase() === targetName);

      const savedVendor = existing
        ? await prisma.householdVendor.update({
            where: { id: existing.id },
            data: {
              unitRate: result.newVendor.unitRate,
              vendorPhone: result.newVendor.vendorPhone || existing.vendorPhone,
            },
          })
        : await prisma.householdVendor.create({
            data: {
              householdId: household.id,
              category: result.newVendor.category,
              displayName: result.newVendor.displayName,
              unit: result.newVendor.unit,
              unitRate: result.newVendor.unitRate,
              vendorPhone: result.newVendor.vendorPhone || null,
              icon: result.newVendor.icon,
              color: result.newVendor.color,
            },
          });

      result.spokenResponseHindi = `Naya vendor ${savedVendor.displayName} jud gaya! Rate ₹${savedVendor.unitRate} per ${savedVendor.unit}.`;
      return NextResponse.json({ ...result, savedVendor });
    }

    // =========================================================================
    // 3. HOUSEHOLD VOICE Q&A (Month/Today Scoped, Accounting for Advances & Payments)
    // =========================================================================
    if (result.intent === 'query_hisaab' && result.query) {
      const currentMonth = monthOf(targetDate);
      const { start, end } = monthRange(currentMonth);

      const vendorWhere: { householdId: string; category?: string } = { householdId: household.id };
      if (result.query.targetCategory) {
        vendorWhere.category = result.query.targetCategory;
      }

      const entryWhere =
        result.query.timeframe === 'today'
          ? { entryDate: targetDate }
          : result.query.timeframe === 'all_time'
          ? {}
          : { entryDate: { gte: start, lte: end } };

      const paymentWhere =
        result.query.timeframe === 'current_month' ? { month: currentMonth } : undefined;

      const vendors = await prisma.householdVendor.findMany({
        where: vendorWhere,
        include: {
          entries: { where: entryWhere },
          payments: paymentWhere ? { where: paymentWhere } : true,
        },
      });

      let totalPayable = 0;
      let totalAdvance = 0;
      let totalPaid = 0;
      let totalQty = 0;
      let daysAbsent = 0;
      let pendingJars = 0;

      for (const v of vendors) {
        pendingJars += v.jarDepositBalance;
        const s = computeHouseholdVendorSummary(v.entries, v.payments, v.unit);
        totalPayable += s.netPayable;
        totalAdvance += s.advanceDeducted;
        totalPaid += s.totalPaid;
        totalQty += s.totalQuantity;
        daysAbsent += s.daysAbsent;
      }

      const timeLabel = result.query.timeframe === 'today' ? 'Aaj' : 'Is mahine';
      const deductNote =
        totalAdvance + totalPaid > 0 ? ` (₹${(totalAdvance + totalPaid).toFixed(0)} advance/payment katkar)` : '';

      let spokenAnswer = '';
      if (result.query.targetCategory === 'water') {
        spokenAnswer = `${timeLabel} paani ka kul hisaab ₹${totalPayable.toFixed(0)} baaki hai${deductNote} (${formatQty(totalQty)} cans). Aapke paas ${pendingJars} khali jar pending hain.`;
      } else if (result.query.targetCategory === 'milk') {
        spokenAnswer = `${timeLabel} doodh ka hisaab ₹${totalPayable.toFixed(0)} baaki hai${deductNote} (${formatQty(totalQty)} Litres).`;
      } else if (result.query.targetCategory === 'laundry') {
        spokenAnswer = `${timeLabel} press ke ${formatQty(totalQty)} kapde diye gaye hain, kul ₹${totalPayable.toFixed(0)}${deductNote}.`;
      } else if (result.query.targetCategory === 'maid') {
        spokenAnswer = `${timeLabel} didi ${daysAbsent} din chhutti pe rahi hain. Kul hisaab ₹${totalPayable.toFixed(0)}${deductNote}.`;
      } else {
        spokenAnswer = `${timeLabel} sabhi vendors ka kul hisaab ₹${totalPayable.toFixed(0)} baaki hai${deductNote}.`;
      }

      result.spokenResponseHindi = spokenAnswer;
      result.queryAnswer = {
        title: result.query.targetCategory
          ? `${formatCategoryLabel(result.query.targetCategory)} Hisaab`
          : `${timeLabel} Ka Kharch`,
        summary: spokenAnswer,
        amount: totalPayable,
        details: `${formatQty(totalQty)} units across ${vendors.length} vendor(s)`,
      };
      return NextResponse.json(result);
    }

    // =========================================================================
    // 4. HOUSEHOLD DOORSTEP LOG (Atomic Server-Side Multi-Item Persistence!)
    // =========================================================================
    if (!result.items || result.items.length === 0) {
      return NextResponse.json({
        success: false,
        error: true,
        intent: 'log_entry',
        reason: 'Aapki aawaaz mein koi doorstep service (doodh, paani, press, maid) detect nahi hui.',
        suggestion: 'Boliye: "Aaj doodh dedh litre liya aur 2 water can aaye" ya "Sunita didi chhutti pe hain".',
        transcript,
        spokenResponseHindi: 'Hisaab update nahi ho paya. Kripya doodh, paani ya maid bolkar bataiye.',
      });
    }

    if (!autoSave) {
      return NextResponse.json(result);
    }

    const batchId = randomUUID();
    const resolvedLoggedBy =
      typeof loggedBy === 'string' && loggedBy.trim() ? loggedBy.trim() : activeMember.name;

    const savedEntries = await prisma.$transaction(async (tx) => {
      const created = [];

      for (const item of result.items) {
        let vendor = await tx.householdVendor.findFirst({
          where: { householdId: household.id, category: item.vendorCategory || 'custom' },
        });

        if (!vendor) {
          vendor = await tx.householdVendor.create({
            data: {
              householdId: household.id,
              category: item.vendorCategory || 'custom',
              displayName: item.vendorName || 'Other Vendor',
              unit: item.unit || 'units',
              unitRate: 50,
              icon: '📦',
            },
          });
        }

        const parsedQty = Number(item.quantity) || 0;
        const parsedEmpty = Number(item.emptyReturned) || 0;
        const parsedAdvance = Number(item.advanceAmount) || (item.action === 'advance' ? parsedQty : 0);

        let calculatedAmount = 0;
        let storedQty = parsedQty;
        let storedUnit = item.unit || vendor.unit;

        if (item.action === 'advance') {
          calculatedAmount = Math.max(0, parsedAdvance);
          storedQty = 1;
          storedUnit = 'rupees';
        } else if (item.action === 'received' || item.action === 'given') {
          calculatedAmount = Math.max(0, parsedQty) * (vendor.unitRate || 0);
        }

        if (vendor.category === 'water' && (item.action === 'received' || item.action === 'returned')) {
          const delivered = item.action === 'received' ? Math.max(0, parsedQty) : 0;
          const returned = parsedEmpty > 0 ? parsedEmpty : item.action === 'returned' ? Math.max(0, parsedQty) : 0;
          const netJarChange = Math.round(delivered - returned);
          if (netJarChange !== 0) {
            vendor = await tx.householdVendor.update({
              where: { id: vendor.id },
              data: { jarDepositBalance: Math.max(0, vendor.jarDepositBalance + netJarChange) },
            });
          }
        }

        const metadataObj: Record<string, unknown> = {};
        if (parsedEmpty > 0) metadataObj.emptyReturned = parsedEmpty;
        if (item.itemsDetail) metadataObj.items = item.itemsDetail;
        if (item.notes) metadataObj.notes = item.notes;
        if (item.action === 'advance' && calculatedAmount > 0) metadataObj.advanceAmount = calculatedAmount;

        const entry = await tx.doorstepEntry.create({
          data: {
            householdId: household.id,
            vendorId: vendor.id,
            memberId: activeMember.id,
            loggedBy: resolvedLoggedBy,
            batchId,
            entryDate: targetDate,
            quantity: storedQty,
            unit: storedUnit,
            action: item.action || 'received',
            metadata: JSON.stringify(metadataObj),
            amountCalculated: calculatedAmount,
            rawTranscript: transcript,
          },
          include: { vendor: true },
        });

        created.push(entry);
      }

      return created;
    });

    return NextResponse.json({
      ...result,
      success: true,
      batchId,
      savedEntries,
    });
  } catch (error: unknown) {
    console.error('Error in /api/household/voice:', error);
    const message = error instanceof Error ? error.message : 'Failed to process household voice command';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
