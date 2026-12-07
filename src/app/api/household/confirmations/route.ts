import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { DEFAULT_HOUSEHOLD_VENDORS, getActiveHousehold, getErrorStatus } from '@/lib/db/context';

/**
 * 2-Sided Opt-In Delivery Confirmations (`/api/household/confirmations`).
 *
 * Bridges the Vendor and Household bounded contexts *only* when a Vendor's
 * `RouteCustomer.linkedHouseholdCode` matches the active `Household.syncCode`.
 * Households retain full sovereignty: vendor deliveries stay `pending` until
 * explicitly confirmed (which idempotently creates a `DoorstepEntry`) or disputed.
 */
export async function GET(req: NextRequest) {
  try {
    const { household } = await getActiveHousehold();
    const statusFilter = req.nextUrl.searchParams.get('status');

    const allowedStatuses =
      statusFilter && ['pending', 'confirmed', 'disputed'].includes(statusFilter)
        ? [statusFilter]
        : ['pending', 'confirmed', 'disputed'];

    const deliveries = await prisma.customerDelivery.findMany({
      where: {
        confirmationStatus: { in: allowedStatuses },
        customer: {
          linkedHouseholdCode: household.syncCode,
        },
      },
      include: {
        customer: {
          include: {
            route: {
              include: {
                business: true,
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 40,
    });

    const formatted = deliveries.map((d) => ({
      id: d.id,
      deliveryDate: d.deliveryDate,
      quantity: d.quantity,
      unit: d.unit,
      action: d.action,
      rateApplied: d.rateApplied,
      amount: d.amount,
      notes: d.notes,
      confirmationStatus: d.confirmationStatus,
      disputeNote: d.disputeNote,
      confirmedAt: d.confirmedAt,
      createdAt: d.createdAt,
      flatNumber: d.customer.flatNumber,
      customerName: d.customer.customerName,
      routeName: d.customer.route.name,
      vendorBusinessName: d.customer.route.business.businessName,
      vendorCategory: d.customer.route.business.category,
      vendorPhone: d.customer.route.business.upiPhone,
    }));

    const pendingCount = formatted.filter((f) => f.confirmationStatus === 'pending').length;

    return NextResponse.json({
      syncCode: household.syncCode,
      pendingCount,
      confirmations: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load vendor confirmations';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { deliveryId, decision, disputeNote } = body || {};

    if (typeof deliveryId !== 'string' || !deliveryId.trim()) {
      return NextResponse.json({ error: 'Missing deliveryId' }, { status: 400 });
    }
    if (decision !== 'confirm' && decision !== 'dispute') {
      return NextResponse.json({ error: 'Invalid decision (expected "confirm" or "dispute")' }, { status: 400 });
    }

    const { household, activeMember } = await getActiveHousehold();

    const delivery = await prisma.customerDelivery.findUnique({
      where: { id: deliveryId },
      include: {
        customer: {
          include: {
            route: {
              include: {
                business: true,
              },
            },
          },
        },
      },
    });

    if (!delivery || delivery.customer.linkedHouseholdCode !== household.syncCode) {
      return NextResponse.json(
        { error: 'Linked vendor delivery not found for your household sync code.' },
        { status: 404 }
      );
    }

    if (decision === 'dispute') {
      const note =
        typeof disputeNote === 'string' && disputeNote.trim()
          ? disputeNote.trim()
          : 'Quantity or delivery mismatch flagged by household';

      const updated = await prisma.customerDelivery.update({
        where: { id: delivery.id },
        data: {
          confirmationStatus: 'disputed',
          disputeNote: note,
          confirmedAt: null,
        },
      });

      return NextResponse.json({
        success: true,
        decision: 'dispute',
        delivery: updated,
      });
    }

    // Confirm delivery & idempotently create matching Household DoorstepEntry
    const business = delivery.customer.route.business;
    const txResult = await prisma.$transaction(async (tx) => {
      const updatedDelivery = await tx.customerDelivery.update({
        where: { id: delivery.id },
        data: {
          confirmationStatus: 'confirmed',
          disputeNote: null,
          confirmedAt: new Date(),
        },
      });

      const existingEntry = await tx.doorstepEntry.findUnique({
        where: { linkedDeliveryId: delivery.id },
      });

      if (existingEntry) {
        return { updatedDelivery, entry: existingEntry, entryCreated: false };
      }

      let hhVendor = await tx.householdVendor.findFirst({
        where: { householdId: household.id, category: business.category },
        orderBy: { createdAt: 'asc' },
      });

      if (!hhVendor) {
        const def = DEFAULT_HOUSEHOLD_VENDORS[business.category];
        hhVendor = await tx.householdVendor.create({
          data: {
            householdId: household.id,
            category: business.category,
            displayName: business.businessName || def?.displayName || 'Doorstep Vendor',
            unit: delivery.unit || def?.unit || 'units',
            unitRate: delivery.rateApplied || business.unitRate || def?.unitRate || 0,
            vendorPhone: business.upiPhone || null,
            icon: def?.icon || '📦',
            color: def?.color || '#3B82F6',
          },
        });
      }

      const entryAction = delivery.action === 'absent' ? 'absent' : 'received';
      const amountCalculated = entryAction === 'absent' ? 0 : delivery.amount;

      const entry = await tx.doorstepEntry.create({
        data: {
          householdId: household.id,
          vendorId: hhVendor.id,
          memberId: activeMember.id,
          loggedBy: activeMember.name,
          linkedDeliveryId: delivery.id,
          entryDate: delivery.deliveryDate,
          quantity: delivery.quantity,
          unit: delivery.unit,
          action: entryAction,
          amountCalculated,
          metadata: JSON.stringify({
            notes: `Confirmed from ${business.businessName} (${delivery.customer.flatNumber})`,
            linkedDeliveryId: delivery.id,
            vendorBusinessName: business.businessName,
          }),
          rawTranscript: `Confirmed ${business.businessName}: ${delivery.quantity} ${delivery.unit}`,
        },
        include: { vendor: true },
      });

      if (business.category === 'water' && entryAction === 'received' && delivery.quantity > 0) {
        await tx.householdVendor.update({
          where: { id: hhVendor.id },
          data: { jarDepositBalance: { increment: Math.round(delivery.quantity) } },
        });
      }

      return { updatedDelivery, entry, entryCreated: true };
    });

    return NextResponse.json({
      success: true,
      decision: 'confirm',
      delivery: txResult.updatedDelivery,
      entryCreated: txResult.entryCreated,
      entry: txResult.entry,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to process delivery confirmation';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
