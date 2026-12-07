import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';
import { getActiveVendorContext, getErrorStatus } from '@/lib/db/context';
import { computeCustomerBalance } from '@/lib/ledger/calculator';
import { isValidISODate, todayISO } from '@/lib/dates';

/**
 * Bulk "Mark Whole Route Delivered" (`POST /api/vendor/customers/bulk-deliver`).
 *
 * Logs every active customer's regular `dailyQuantity` (> 0) for `targetDate`
 * ONLY if that customer has not already been logged on `targetDate`.
 * All created rows share one `batchId` so a single voice/button Undo rolls back
 * the entire bulk route run atomically.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const targetDate = isValidISODate(body?.date) ? body.date : todayISO();
    const routeId = typeof body?.routeId === 'string' ? body.routeId : undefined;

    const { business, activeRoute, trade } = await getActiveVendorContext(routeId);

    const customers = await prisma.routeCustomer.findMany({
      where: { routeId: activeRoute.id },
      include: { deliveries: true, payments: true },
      orderBy: { flatNumber: 'asc' },
    });

    const eligible = customers.filter((c) => {
      if (c.dailyQuantity <= 0) return false;
      const alreadyLogged = c.deliveries.some((d) => d.deliveryDate === targetDate);
      return !alreadyLogged;
    });

    if (eligible.length === 0) {
      return NextResponse.json({
        success: true,
        batchId: null,
        date: targetDate,
        count: 0,
        skippedCount: customers.length,
        totalQuantity: 0,
        totalAmount: 0,
        updatedCustomers: [],
        message: 'All regular flats on this route are already logged for this date.',
      });
    }

    const batchId = randomUUID();
    const unitRate = business.unitRate;

    await prisma.$transaction(
      eligible.map((c) =>
        prisma.customerDelivery.create({
          data: {
            customerId: c.id,
            batchId,
            deliveryDate: targetDate,
            quantity: c.dailyQuantity,
            unit: trade.unit,
            action: 'received',
            rateApplied: unitRate,
            amount: c.dailyQuantity * unitRate,
            notes: 'Bulk route delivery',
            confirmationStatus: c.linkedHouseholdCode ? 'pending' : 'unlinked',
          },
        })
      )
    );

    let totalQuantity = 0;
    let totalAmount = 0;
    const updatedCustomers = eligible.map((c) => {
      const addedAmount = c.dailyQuantity * unitRate;
      totalQuantity += c.dailyQuantity;
      totalAmount += addedAmount;
      const priorPending = computeCustomerBalance(c.deliveries, c.payments).pendingBalance;
      return {
        id: c.id,
        flatNumber: c.flatNumber,
        customerName: c.customerName,
        quantity: c.dailyQuantity,
        unit: trade.unit,
        addedAmount,
        newBalance: Math.max(0, priorPending + addedAmount),
        linkedHouseholdCode: c.linkedHouseholdCode,
      };
    });

    return NextResponse.json({
      success: true,
      batchId,
      date: targetDate,
      count: eligible.length,
      skippedCount: customers.length - eligible.length,
      totalQuantity,
      totalAmount,
      updatedCustomers,
      message: `Marked ${eligible.length} flat${eligible.length === 1 ? '' : 's'} delivered (${totalQuantity} ${trade.short} • ₹${totalAmount.toFixed(0)}).`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to bulk deliver route';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
