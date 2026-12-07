import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveVendorContext, getErrorStatus } from '@/lib/db/context';
import { computeCustomerBalance } from '@/lib/ledger/calculator';

/**
 * Event-sourced Vendor Customer Payment endpoint (`/api/vendor/payments`).
 * Supports full OR partial payments (UPI, Cash, Bank) with complete audit history.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { customerId, amount, method = 'upi', note } = body;

    if (!customerId) {
      return NextResponse.json({ error: 'Missing customerId' }, { status: 400 });
    }

    const parsedAmt = parseFloat(amount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      return NextResponse.json({ error: 'Payment amount must be greater than 0' }, { status: 400 });
    }

    const { routes } = await getActiveVendorContext();
    const customer = await prisma.routeCustomer.findFirst({
      where: { id: customerId, routeId: { in: routes.map((r) => r.id) } },
    });

    if (!customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    const payment = await prisma.customerPayment.create({
      data: {
        customerId: customer.id,
        amount: parsedAmt,
        method: ['upi', 'cash', 'bank'].includes(method) ? method : 'upi',
        note: typeof note === 'string' && note.trim() ? note.trim() : null,
      },
    });

    const refreshed = await prisma.routeCustomer.findUniqueOrThrow({
      where: { id: customer.id },
      include: {
        deliveries: { orderBy: [{ deliveryDate: 'asc' }, { createdAt: 'asc' }] },
        payments: { orderBy: { paidAt: 'desc' } },
      },
    });

    return NextResponse.json({
      success: true,
      payment,
      customer: {
        ...refreshed,
        ...computeCustomerBalance(refreshed.deliveries, refreshed.payments),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to record payment';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing payment id' }, { status: 400 });

    const { routes } = await getActiveVendorContext();
    const existing = await prisma.customerPayment.findFirst({
      where: { id, customer: { routeId: { in: routes.map((r) => r.id) } } },
    });

    if (!existing) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });

    await prisma.customerPayment.delete({ where: { id } });
    return NextResponse.json({ success: true, deletedId: id });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete payment';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
