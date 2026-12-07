import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getActiveVendorContext, getErrorStatus } from '@/lib/db/context';
import { parseVendorWithAI } from '@/lib/ai-parser';
import { computeCustomerBalance } from '@/lib/ledger/calculator';
import { findCustomerMatch, normalizeFlat } from '@/lib/customer-match';
import { isValidISODate, monthOf, monthRange, todayISO } from '@/lib/dates';
import { formatQty } from '@/lib/persona';

/**
 * Dedicated Vendor Voice Endpoint (`/api/vendor/voice`).
 *
 * Strictly scoped to the Vendor bounded context (`VendorBusiness`, `DeliveryRoute`,
 * `RouteCustomer`, `CustomerDelivery`, `CustomerPayment`). Physically cannot touch
 * any Household tables.
 *
 * Balances are 100% event-sourced (`SUM(deliveries.amount) - SUM(payments.amount)`),
 * and multi-flat voice batches share a `batchId` for atomic single-step voice undo.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { transcript, date, routeId, intentHint } = body || {};

    if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
      return NextResponse.json({ error: 'Missing or invalid transcript' }, { status: 400 });
    }

    const targetDate = isValidISODate(date) ? date : todayISO();
    const { business, activeRoute, trade } = await getActiveVendorContext(routeId);
    const result = await parseVendorWithAI(
      transcript,
      trade.unit,
      typeof intentHint === 'string' ? intentHint : undefined
    );

    // =========================================================================
    // 1. ATOMIC BATCH VOICE UNDO (Vendor CustomerDelivery ONLY)
    // =========================================================================
    if (result.intent === 'undo_last') {
      const lastDelivery = await prisma.customerDelivery.findFirst({
        where: { customer: { routeId: activeRoute.id } },
        orderBy: { createdAt: 'desc' },
        include: { customer: true },
      });

      if (!lastDelivery) {
        return NextResponse.json({
          ...result,
          success: true,
          undo: false,
          spokenResponseHindi: 'रद्द करने के लिए कोई हालिया रूट डिलीवरी नहीं मिली।',
          message: 'No recent route delivery found to undo.',
        });
      }

      const toRollback = lastDelivery.batchId
        ? await prisma.customerDelivery.findMany({
            where: { batchId: lastDelivery.batchId, customer: { routeId: activeRoute.id } },
            include: { customer: true },
          })
        : [lastDelivery];

      await prisma.customerDelivery.deleteMany({
        where: { id: { in: toRollback.map((d) => d.id) } },
      });

      // Recompute event-sourced balance for the primary affected customer
      const refreshedCust = await prisma.routeCustomer.findUnique({
        where: { id: lastDelivery.customerId },
        include: { deliveries: true, payments: true },
      });
      const restoredBalance = refreshedCust
        ? computeCustomerBalance(refreshedCust.deliveries, refreshedCust.payments).pendingBalance
        : 0;

      const label =
        toRollback.length === 1
          ? `${lastDelivery.customer.customerName || lastDelivery.customer.flatNumber} - ${formatQty(lastDelivery.quantity)} ${lastDelivery.unit}`
          : `${toRollback.length} flats (${toRollback.map((d) => d.customer.flatNumber).join(', ')})`;

      return NextResponse.json({
        ...result,
        success: true,
        undo: true,
        undoneType: 'vendor_delivery',
        undoneCount: toRollback.length,
        spokenResponseHindi: `पिछली डिलीवरी (${label}) रद्द कर दी गई है।`,
        message: `Undone route delivery: ${label}. Restored balance: ₹${restoredBalance.toFixed(0)}`,
      });
    }

    // =========================================================================
    // 2. VENDOR ROUTE Q&A (Event-Sourced Receivables & Per-Flat Balance)
    // =========================================================================
    if (result.intent === 'query_hisaab' && result.query) {
      const currentMonth = monthOf(targetDate);
      const { start, end } = monthRange(currentMonth);

      const customers = await prisma.routeCustomer.findMany({
        where: { routeId: activeRoute.id },
        include: { deliveries: true, payments: true },
        orderBy: { flatNumber: 'asc' },
      });

      const hasTarget = Boolean(result.query.targetFlat || result.query.targetCustomer);
      if (hasTarget) {
        const matched = findCustomerMatch(customers, {
          flatNumber: result.query.targetFlat,
          customerName: result.query.targetCustomer,
        });

        if (!matched) {
          const label = result.query.targetFlat || result.query.targetCustomer || 'Customer';
          return NextResponse.json({
            success: false,
            error: true,
            intent: 'query_hisaab',
            transcript,
            reason: `${label} aapke route (${activeRoute.name}) mein nahi mila.`,
            suggestion: 'Kripya sahi flat number ya customer ka naam boliye (jaise "Flat 402 ka kitna pending balance hai?").',
            spokenResponseHindi: `${label} aapke route mein nahi mila. Kripya sahi flat number boliye.`,
          });
        }

        const totals = computeCustomerBalance(matched.deliveries, matched.payments);
        const monthDeliveries = matched.deliveries.filter(
          (d) => d.deliveryDate >= start && d.deliveryDate <= end
        );
        const deliveredQty = monthDeliveries
          .filter((d) => d.action !== 'absent')
          .reduce((sum, d) => sum + d.quantity, 0);
        const absentDays = monthDeliveries.filter((d) => d.action === 'absent').length;

        const spokenAnswer = `${matched.customerName} (${matched.flatNumber}) ka pending balance ₹${totals.pendingBalance.toFixed(0)} hai. Is mahine ${formatQty(deliveredQty)} ${trade.short} deliver hua${absentDays > 0 ? ` aur ${absentDays} chhutti` : ''}.`;
        result.spokenResponseHindi = spokenAnswer;
        result.queryAnswer = {
          title: `${matched.flatNumber} — ${matched.customerName}`,
          summary: spokenAnswer,
          amount: totals.pendingBalance,
          details: `${formatQty(deliveredQty)} ${trade.short} this month • Paid ₹${totals.totalPaid.toFixed(0)} • ${absentDays} leave(s)`,
        };
        return NextResponse.json(result);
      }

      let totalPending = 0;
      let pendingFlats = 0;
      let totalDelivered = 0;

      for (const c of customers) {
        const totals = computeCustomerBalance(c.deliveries, c.payments);
        totalPending += totals.pendingBalance;
        if (totals.pendingBalance > 0) pendingFlats += 1;
        totalDelivered += c.deliveries
          .filter((d) => d.deliveryDate >= start && d.deliveryDate <= end && d.action !== 'absent')
          .reduce((sum, d) => sum + d.quantity, 0);
      }

      const spokenAnswer = `${activeRoute.name} mein kul ₹${totalPending.toFixed(0)} vasooli baaki hai (${pendingFlats} flats pending). Is mahine kul ${formatQty(totalDelivered)} ${trade.short} deliver hue hain.`;
      result.spokenResponseHindi = spokenAnswer;
      result.queryAnswer = {
        title: `${activeRoute.name} — Vasooli Summary`,
        summary: spokenAnswer,
        amount: totalPending,
        details: `${pendingFlats}/${customers.length} flats pending • ${formatQty(totalDelivered)} ${trade.short} this month`,
      };
      return NextResponse.json(result);
    }

    // =========================================================================
    // 3. ADD FLAT / CUSTOMER TO ACTIVE ROUTE VIA VOICE
    // =========================================================================
    if (result.intent === 'add_customer' && result.newCustomer) {
      const { flatNumber, customerName, dailyQuantity, phone } = result.newCustomer;
      const normFlat = normalizeFlat(flatNumber);
      const hasRealName = Boolean(
        customerName && customerName.trim() && customerName.trim().toLowerCase() !== 'resident'
      );

      if (!normFlat && !hasRealName) {
        return NextResponse.json({
          success: false,
          error: true,
          intent: 'add_customer',
          transcript,
          reason: 'Flat number aur customer ka naam samajh nahi aaya.',
          suggestion: 'Boliye: "Add 405 flat number Nandaniya ji" ya "फ्लैट 405 नंदानिया जी को जोड़ो".',
          spokenResponseHindi: 'Naya flat add nahi ho paya. Kripya flat number aur naam saaf boliye.',
        });
      }

      const existingCustomers = await prisma.routeCustomer.findMany({
        where: { routeId: activeRoute.id },
      });
      const existing = findCustomerMatch(existingCustomers, { flatNumber, customerName });
      const resolvedFlatDisplay = normFlat ? `Flat ${normFlat}` : existing?.flatNumber || customerName;
      const resolvedNormKey = normFlat || existing?.normalizedFlat || customerName.trim().toUpperCase();

      const savedCustomer = existing
        ? await prisma.routeCustomer.update({
            where: { id: existing.id },
            data: {
              flatNumber: normFlat ? resolvedFlatDisplay : existing.flatNumber,
              normalizedFlat: normFlat ? resolvedNormKey : existing.normalizedFlat,
              customerName: hasRealName ? customerName : existing.customerName,
              dailyQuantity: dailyQuantity !== undefined ? dailyQuantity : existing.dailyQuantity,
              phone: phone || existing.phone,
            },
          })
        : await prisma.routeCustomer.create({
            data: {
              routeId: activeRoute.id,
              flatNumber: resolvedFlatDisplay,
              normalizedFlat: resolvedNormKey,
              customerName: hasRealName ? customerName : 'Resident',
              dailyQuantity: dailyQuantity !== undefined ? dailyQuantity : 0,
              phone: phone || null,
            },
          });

      return NextResponse.json({
        ...result,
        success: true,
        savedCustomer: { ...savedCustomer, pendingBalance: 0 },
      });
    }

    // =========================================================================
    // 4. VENDOR ROUTE DELIVERY BATCH (Atomic Transaction + Shared batchId + Rate Snapshot)
    // =========================================================================
    if (!result.deliveries || result.deliveries.length === 0) {
      return NextResponse.json({
        success: false,
        error: true,
        intent: 'vendor_delivery',
        transcript,
        reason: 'Aapki aawaaz mein koi flat number ya customer ka naam detect nahi hua.',
        suggestion: 'Boliye: "Flat 402 dedh litre, Flat 501 do litre, Flat 104 chhutti" ya "Gupta ji ko 2 extra diya".',
        spokenResponseHindi: 'Delivery note nahi ho payi. Kripya flat number ya customer ka naam saaf boliye.',
      });
    }

    const customers = await prisma.routeCustomer.findMany({
      where: { routeId: activeRoute.id },
      include: { deliveries: true, payments: true },
    });

    const unitRate = business.unitRate;
    const batchId = randomUUID();
    const matchedOps: Array<{
      customer: (typeof customers)[number];
      quantity: number;
      unit: string;
      action: string;
      isExtra: boolean;
      amount: number;
    }> = [];
    const unmatchedTargets: string[] = [];

    for (const del of result.deliveries) {
      const matched = findCustomerMatch(customers, {
        flatNumber: del.flatNumber,
        customerName: del.customerName,
      });

      if (!matched) {
        unmatchedTargets.push(del.customerName || del.flatNumber || 'Unknown');
        continue;
      }

      const unit = del.unit || trade.unit;
      const deliveryAmount = del.action === 'absent' ? 0 : del.quantity * unitRate;
      matchedOps.push({
        customer: matched,
        quantity: del.quantity,
        unit,
        action: del.action,
        isExtra: Boolean(del.isExtra),
        amount: deliveryAmount,
      });
    }

    if (matchedOps.length === 0) {
      return NextResponse.json({
        success: false,
        error: true,
        intent: 'vendor_delivery',
        transcript,
        unmatchedTargets,
        reason: `Customer ya Flat (${unmatchedTargets.join(', ')}) aapke route (${activeRoute.name}) mein nahi mila.`,
        suggestion: 'Pehle flat ko "Add Flat" se jodein, ya sahi flat number / naam boliye.',
        spokenResponseHindi: 'Hisaab update nahi ho paya. Yeh flat ya customer aapke route mein nahi mile.',
      });
    }

    await prisma.$transaction(
      matchedOps.map((op) =>
        prisma.customerDelivery.create({
          data: {
            customerId: op.customer.id,
            batchId,
            deliveryDate: targetDate,
            quantity: op.quantity,
            unit: op.unit,
            action: op.action,
            rateApplied: unitRate,
            amount: op.amount,
            notes: op.isExtra
              ? `Extra ${op.unit} delivered`
              : op.action === 'absent'
              ? 'Chhutti'
              : 'Regular delivery',
            confirmationStatus: op.customer.linkedHouseholdCode ? 'pending' : 'unlinked',
          },
        })
      )
    );

    // Recompute live event-sourced balances for every updated customer
    const updatedCustomers = [];
    const runningAdded = new Map<string, number>();

    for (const op of matchedOps) {
      const prior = computeCustomerBalance(op.customer.deliveries, op.customer.payments).pendingBalance;
      const addedSoFar = (runningAdded.get(op.customer.id) || 0) + op.amount;
      runningAdded.set(op.customer.id, addedSoFar);
      const newBalance = Math.max(0, prior + addedSoFar);

      updatedCustomers.push({
        id: op.customer.id,
        flatNumber: op.customer.flatNumber,
        customerName: op.customer.customerName,
        newBalance,
        quantity: op.quantity,
        unit: op.unit,
        isExtra: op.isExtra,
        action: op.action,
      });
    }

    const summaryParts = updatedCustomers.map((u) =>
      u.action === 'absent'
        ? `${u.customerName} (${u.flatNumber}) chhutti`
        : `${u.customerName} (${u.flatNumber}) ko ${formatQty(u.quantity)} ${trade.spokenUnit}${u.isExtra ? ' extra' : ''}`
    );

    const balanceTail =
      updatedCustomers.length === 1 && updatedCustomers[0].action !== 'absent'
        ? ` Naya balance: ₹${updatedCustomers[0].newBalance.toFixed(0)}.`
        : '';
    const unmatchedTail =
      unmatchedTargets.length > 0 ? ` (${unmatchedTargets.join(', ')} route mein nahi mile.)` : '';

    result.spokenResponseHindi = `${summaryParts.join(', ')} note ho gaya!${balanceTail}${unmatchedTail}`;

    return NextResponse.json({
      ...result,
      success: true,
      batchId,
      updatedCustomers,
      unmatchedTargets,
    });
  } catch (error: unknown) {
    console.error('Error in /api/vendor/voice:', error);
    const message = error instanceof Error ? error.message : 'Failed to process vendor voice command';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
