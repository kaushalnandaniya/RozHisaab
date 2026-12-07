import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getActiveHousehold, getErrorStatus } from '@/lib/db/context';
import { computeHouseholdVendorSummary } from '@/lib/ledger/calculator';
import { generateWhatsAppMessage, createWhatsAppShareLink } from '@/lib/whatsapp';
import { formatMonthLabel, isValidMonth, monthOf, monthRange } from '@/lib/dates';
import type { SettlementSummary } from '@/types';

export async function GET(req: NextRequest) {
  try {
    const vendorId = req.nextUrl.searchParams.get('vendorId');
    const monthParam = req.nextUrl.searchParams.get('month');
    const scope = req.nextUrl.searchParams.get('scope');

    if (!vendorId) {
      return NextResponse.json({ error: 'Missing vendorId' }, { status: 400 });
    }

    const { household } = await getActiveHousehold();
    const targetMonth = monthParam && isValidMonth(monthParam) ? monthParam : monthOf();
    const { start, end } = monthRange(targetMonth);

    const vendor = await prisma.householdVendor.findFirst({
      where: { id: vendorId, householdId: household.id },
      include: {
        entries: {
          where: scope === 'all' ? undefined : { entryDate: { gte: start, lte: end } },
          orderBy: { entryDate: 'asc' },
        },
        payments: {
          where: scope === 'all' ? undefined : { month: targetMonth },
          orderBy: { paidAt: 'desc' },
        },
      },
    });

    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }

    const calc = computeHouseholdVendorSummary(vendor.entries, vendor.payments, vendor.unit);
    const cleanPhone = vendor.vendorPhone ? vendor.vendorPhone.replace(/[^0-9]/g, '') : '';
    const upiLink =
      cleanPhone && calc.netPayable > 0
        ? `upi://pay?pa=${cleanPhone}@upi&pn=${encodeURIComponent(vendor.displayName)}&am=${calc.netPayable.toFixed(0)}`
        : undefined;

    const summary: SettlementSummary = {
      vendorId: vendor.id,
      vendorName: vendor.category,
      displayName: vendor.displayName,
      unit: vendor.unit,
      unitRate: vendor.unitRate,
      month: scope === 'all' ? 'All Time' : formatMonthLabel(targetMonth),
      totalQuantity: calc.totalQuantity,
      totalDaysPresent: calc.daysPresent,
      totalDaysAbsent: calc.daysAbsent,
      totalEmptyReturned: calc.totalEmptyReturned,
      pendingJarBalance: vendor.jarDepositBalance,
      advanceDeducted: calc.advanceDeducted + calc.totalPaid,
      totalAmountPayable: calc.netPayable,
      whatsappMessage: '',
      upiPaymentLink: upiLink,
      entries: vendor.entries as unknown as SettlementSummary['entries'],
    };

    summary.whatsappMessage = generateWhatsAppMessage(summary);
    const shareUrl = createWhatsAppShareLink(vendor.vendorPhone || undefined, summary.whatsappMessage);

    return NextResponse.json({
      summary,
      shareUrl,
      month: targetMonth,
      payments: vendor.payments,
      totalCharges: calc.totalCharges,
      totalPaid: calc.totalPaid,
      advancesOnly: calc.advanceDeducted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to generate settlement';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

/** Record a full or partial HouseholdPayment for a vendor month. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { vendorId, month, amount, method = 'upi', note } = body;

    if (!vendorId) return NextResponse.json({ error: 'Missing vendorId' }, { status: 400 });
    const parsedAmt = parseFloat(amount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      return NextResponse.json({ error: 'Payment amount must be greater than 0' }, { status: 400 });
    }

    const { household } = await getActiveHousehold();
    const vendor = await prisma.householdVendor.findFirst({ where: { id: vendorId, householdId: household.id } });
    if (!vendor) return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });

    const targetMonth = month && isValidMonth(month) ? month : monthOf();

    const payment = await prisma.householdPayment.create({
      data: {
        householdId: household.id,
        vendorId: vendor.id,
        month: targetMonth,
        amount: parsedAmt,
        method: ['upi', 'cash', 'bank'].includes(method) ? method : 'upi',
        note: typeof note === 'string' && note.trim() ? note.trim() : null,
      },
    });

    return NextResponse.json({ success: true, payment });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to record payment';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing payment id' }, { status: 400 });
    const { household } = await getActiveHousehold();

    const existing = await prisma.householdPayment.findFirst({ where: { id, householdId: household.id } });
    if (!existing) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });

    await prisma.householdPayment.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete payment';
    return NextResponse.json({ error: message }, { status: getErrorStatus(error) });
  }
}
