import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveVendorContext, getErrorStatus } from '@/lib/db/context';
import { computeCustomerBalance } from '@/lib/ledger/calculator';
import { normalizeFlat } from '@/lib/customer-match';
import { isValidISODate } from '@/lib/dates';

function formatEnrichedCustomer(c: {
  id: string;
  routeId: string;
  flatNumber: string;
  normalizedFlat: string;
  customerName: string;
  phone: string | null;
  dailyQuantity: number;
  linkedHouseholdCode: string | null;
  createdAt: Date;
  deliveries: Array<{
    id: string;
    customerId: string;
    batchId: string | null;
    deliveryDate: string;
    quantity: number;
    unit: string;
    action: string;
    rateApplied: number;
    amount: number;
    notes: string | null;
    confirmationStatus: string;
    disputeNote: string | null;
    confirmedAt: Date | null;
    createdAt: Date;
  }>;
  payments: Array<{
    id: string;
    customerId: string;
    amount: number;
    method: string;
    note: string | null;
    paidAt: Date;
  }>;
}) {
  const totals = computeCustomerBalance(c.deliveries, c.payments);
  return {
    ...c,
    ...totals,
  };
}

export async function GET(req: NextRequest) {
  try {
    const routeId = req.nextUrl.searchParams.get('routeId');
    const { activeRoute } = await getActiveVendorContext(routeId);

    const customers = await prisma.routeCustomer.findMany({
      where: { routeId: activeRoute.id },
      include: {
        deliveries: { orderBy: [{ deliveryDate: 'asc' }, { createdAt: 'asc' }] },
        payments: { orderBy: { paidAt: 'desc' } },
      },
      orderBy: { flatNumber: 'asc' },
    });

    return NextResponse.json({
      route: activeRoute,
      customers: customers.map(formatEnrichedCustomer),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch customers';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { flatNumber, customerName, phone, dailyQuantity, linkedHouseholdCode, routeId } = body;
    const { activeRoute } = await getActiveVendorContext(routeId);

    const rawFlat = typeof flatNumber === 'string' && flatNumber.trim() ? flatNumber.trim() : 'Flat 101';
    const normFlat = normalizeFlat(rawFlat) || rawFlat.toUpperCase();

    const duplicate = await prisma.routeCustomer.findUnique({
      where: { routeId_normalizedFlat: { routeId: activeRoute.id, normalizedFlat: normFlat } },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: `${duplicate.flatNumber} (${duplicate.customerName}) already exists on ${activeRoute.name}.` },
        { status: 409 }
      );
    }

    const parsedDaily = dailyQuantity !== undefined && dailyQuantity !== '' ? parseFloat(dailyQuantity) : 1.0;
    const normalizedSyncCode =
      typeof linkedHouseholdCode === 'string' && linkedHouseholdCode.trim()
        ? linkedHouseholdCode.trim().toUpperCase()
        : null;

    const customer = await prisma.routeCustomer.create({
      data: {
        routeId: activeRoute.id,
        flatNumber: rawFlat,
        normalizedFlat: normFlat,
        customerName: typeof customerName === 'string' && customerName.trim() ? customerName.trim() : 'Resident',
        phone: typeof phone === 'string' && phone.trim() ? phone.trim() : null,
        dailyQuantity: Number.isFinite(parsedDaily) && parsedDaily >= 0 ? parsedDaily : 1.0,
        linkedHouseholdCode: normalizedSyncCode,
      },
      include: { deliveries: true, payments: true },
    });

    return NextResponse.json({ success: true, customer: formatEnrichedCustomer(customer) });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create customer';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      customerId,
      deliveryDate,
      quantity,
      action,
      notes,
      clearBalance,
      clearDate,
      deleteDeliveryId,
      paymentMethod = 'upi',
      paymentNote,
      mode = 'set',
      flatNumber,
      customerName,
      phone,
      dailyQuantity,
      linkedHouseholdCode,
    } = body;

    if (!customerId) {
      return NextResponse.json({ error: 'Missing customerId' }, { status: 400 });
    }

    const { business, routes, trade } = await getActiveVendorContext();
    const routeIds = routes.map((r) => r.id);

    const customer = await prisma.routeCustomer.findFirst({
      where: { id: customerId, routeId: { in: routeIds } },
      include: { deliveries: true, payments: true },
    });

    if (!customer) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    const loadFull = () =>
      prisma.routeCustomer.findUniqueOrThrow({
        where: { id: customerId },
        include: {
          deliveries: { orderBy: [{ deliveryDate: 'asc' }, { createdAt: 'asc' }] },
          payments: { orderBy: { paidAt: 'desc' } },
        },
      });

    // 1. Event-sourced "Mark as Paid": inserts an immutable CustomerPayment for exact pendingBalance!
    if (clearBalance === true) {
      const currentTotals = computeCustomerBalance(customer.deliveries, customer.payments);
      if (currentTotals.pendingBalance > 0) {
        await prisma.customerPayment.create({
          data: {
            customerId,
            amount: currentTotals.pendingBalance,
            method: ['upi', 'cash', 'bank'].includes(paymentMethod) ? paymentMethod : 'upi',
            note: typeof paymentNote === 'string' && paymentNote.trim() ? paymentNote.trim() : 'Full settlement (Marked as Paid)',
          },
        });
      }
      const updated = await loadFull();
      return NextResponse.json({ success: true, customer: formatEnrichedCustomer(updated) });
    }

    // 1b. Delete a specific CustomerDelivery by ID (for instant 1-tap Undo on quick deliveries)
    if (typeof deleteDeliveryId === 'string' && deleteDeliveryId.trim()) {
      await prisma.customerDelivery.deleteMany({
        where: { id: deleteDeliveryId, customerId },
      });
      const updated = await loadFull();
      return NextResponse.json({ success: true, customer: formatEnrichedCustomer(updated) });
    }

    // 1c. Clear / unmark all deliveries on a specific date so the flat returns to Remaining cleanly
    if (clearDate === true) {
      if (!isValidISODate(deliveryDate)) {
        return NextResponse.json({ error: 'Missing or invalid deliveryDate (expected YYYY-MM-DD)' }, { status: 400 });
      }
      await prisma.customerDelivery.deleteMany({
        where: { customerId, deliveryDate },
      });
      const updated = await loadFull();
      return NextResponse.json({ success: true, cleared: true, customer: formatEnrichedCustomer(updated) });
    }

    // 2. Customer profile edit (without deliveryDate)
    if (
      !deliveryDate &&
      (flatNumber !== undefined ||
        customerName !== undefined ||
        phone !== undefined ||
        dailyQuantity !== undefined ||
        linkedHouseholdCode !== undefined)
    ) {
      const parsedDaily = dailyQuantity !== undefined ? parseFloat(dailyQuantity) : undefined;
      const nextFlat = flatNumber !== undefined ? String(flatNumber).trim() : undefined;
      const nextSyncCode =
        linkedHouseholdCode !== undefined
          ? typeof linkedHouseholdCode === 'string' && linkedHouseholdCode.trim()
            ? linkedHouseholdCode.trim().toUpperCase()
            : null
          : undefined;
      await prisma.routeCustomer.update({
        where: { id: customerId },
        data: {
          flatNumber: nextFlat,
          normalizedFlat: nextFlat ? normalizeFlat(nextFlat) || nextFlat.toUpperCase() : undefined,
          customerName: customerName !== undefined ? String(customerName).trim() : undefined,
          phone: phone !== undefined ? String(phone).trim() || null : undefined,
          dailyQuantity: parsedDaily !== undefined && Number.isFinite(parsedDaily) ? Math.max(0, parsedDaily) : undefined,
          linkedHouseholdCode: nextSyncCode,
        },
      });
      const updated = await loadFull();
      return NextResponse.json({ success: true, customer: formatEnrichedCustomer(updated) });
    }

    // 3. Delivery record add / day-override (with rateApplied snapshot!)
    if (!isValidISODate(deliveryDate)) {
      return NextResponse.json({ error: 'Missing or invalid deliveryDate (expected YYYY-MM-DD)' }, { status: 400 });
    }

    const unitRate = business.unitRate;
    const resolvedAction = action || 'received';
    const qty = resolvedAction === 'absent' ? 0 : Math.max(0, parseFloat(quantity) || 0);
    const newAmount = resolvedAction === 'absent' ? 0 : qty * unitRate;
    const initialConfirmationStatus = customer.linkedHouseholdCode ? 'pending' : 'unlinked';

    const savedDeliveryId = await prisma.$transaction(async (tx) => {
      if (mode === 'add' && resolvedAction !== 'absent') {
        const created = await tx.customerDelivery.create({
          data: {
            customerId,
            deliveryDate,
            quantity: qty,
            unit: trade.unit,
            action: resolvedAction,
            rateApplied: unitRate,
            amount: newAmount,
            notes: notes || (resolvedAction === 'extra' ? `Extra ${trade.unit}` : 'Quick delivery'),
            confirmationStatus: initialConfirmationStatus,
          },
        });
        return created.id;
      }

      // Canonical day-override: reconciles any multi-row deliveries on that date cleanly
      const existingDeliveries = await tx.customerDelivery.findMany({
        where: { customerId, deliveryDate },
        orderBy: { createdAt: 'asc' },
      });

      if (existingDeliveries.length > 0) {
        const [primary, ...extras] = existingDeliveries;
        if (extras.length > 0) {
          await tx.customerDelivery.deleteMany({
            where: { id: { in: extras.map((e) => e.id) } },
          });
        }
        await tx.customerDelivery.update({
          where: { id: primary.id },
          data: {
            quantity: qty,
            unit: trade.unit,
            action: resolvedAction,
            rateApplied: unitRate,
            amount: newAmount,
            notes: notes || (resolvedAction === 'absent' ? 'Chhutti' : undefined),
            confirmationStatus: initialConfirmationStatus,
            disputeNote: null,
            confirmedAt: null,
          },
        });
        return primary.id;
      } else {
        const created = await tx.customerDelivery.create({
          data: {
            customerId,
            deliveryDate,
            quantity: qty,
            unit: trade.unit,
            action: resolvedAction,
            rateApplied: unitRate,
            amount: newAmount,
            notes: notes || (resolvedAction === 'absent' ? 'Chhutti' : undefined),
            confirmationStatus: initialConfirmationStatus,
          },
        });
        return created.id;
      }
    });

    const updated = await loadFull();
    return NextResponse.json({
      success: true,
      deliveryId: savedDeliveryId,
      customer: formatEnrichedCustomer(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update customer';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing customer id' }, { status: 400 });

    const { routes } = await getActiveVendorContext();
    const existing = await prisma.routeCustomer.findFirst({
      where: { id, routeId: { in: routes.map((r) => r.id) } },
    });
    if (!existing) return NextResponse.json({ error: 'Customer not found' }, { status: 404 });

    await prisma.routeCustomer.delete({ where: { id } });
    return NextResponse.json({ success: true, message: 'Customer deleted from route' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete customer';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
