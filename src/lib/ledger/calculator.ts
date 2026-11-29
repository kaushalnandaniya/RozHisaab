/**
 * Pure, deterministic ledger & balance calculators.
 *
 * Single source of truth used by both Household and Vendor APIs so balances,
 * monthly ledgers, voice Q&A, and WhatsApp invoices can NEVER drift.
 *
 * Vendor customer balances are 100% event-sourced:
 *   pendingBalance = max(0, SUM(deliveries.amount) - SUM(payments.amount))
 */

export interface DeliveryLike {
  deliveryDate: string;
  quantity: number;
  action: string;
  amount: number;
}

export interface PaymentLike {
  amount: number;
}

export interface CustomerLedgerTotals {
  totalBilled: number;
  totalPaid: number;
  pendingBalance: number;
  creditBalance: number;
}

export function computeCustomerBalance(
  deliveries: DeliveryLike[],
  payments: PaymentLike[]
): CustomerLedgerTotals {
  let totalBilled = 0;
  for (const d of deliveries) {
    if (d.action !== 'absent') {
      totalBilled += Number(d.amount) || 0;
    }
  }

  let totalPaid = 0;
  for (const p of payments) {
    totalPaid += Number(p.amount) || 0;
  }

  const net = totalBilled - totalPaid;
  return {
    totalBilled: Math.round(totalBilled * 100) / 100,
    totalPaid: Math.round(totalPaid * 100) / 100,
    pendingBalance: Math.max(0, Math.round(net * 100) / 100),
    creditBalance: net < 0 ? Math.round(Math.abs(net) * 100) / 100 : 0,
  };
}

export interface HouseholdEntryLike {
  quantity: number;
  action: string;
  amountCalculated: number;
  metadata?: string | null;
}

export interface HouseholdVendorSummary {
  totalQuantity: number;
  totalCharges: number;
  advanceDeducted: number;
  totalPaid: number;
  netPayable: number;
  daysPresent: number;
  daysAbsent: number;
  totalEmptyReturned: number;
  entryCount: number;
}

export function computeHouseholdVendorSummary(
  entries: HouseholdEntryLike[],
  payments: PaymentLike[] = [],
  unit: string = 'units'
): HouseholdVendorSummary {
  let totalQuantity = 0;
  let totalCharges = 0;
  let advanceDeducted = 0;
  let daysPresent = 0;
  let daysAbsent = 0;
  let totalEmptyReturned = 0;

  for (const e of entries) {
    if (e.action === 'advance') {
      advanceDeducted += Number(e.amountCalculated) || 0;
    } else if (e.action === 'absent') {
      daysAbsent += 1;
    } else if (e.action === 'received' || e.action === 'given') {
      totalQuantity += Number(e.quantity) || 0;
      totalCharges += Number(e.amountCalculated) || 0;
      if (unit === 'day') daysPresent += 1;
    }

    if (e.metadata) {
      try {
        const meta = JSON.parse(e.metadata);
        if (meta.emptyReturned) {
          totalEmptyReturned += Number(meta.emptyReturned) || 0;
        }
      } catch {
        // ignore malformed metadata
      }
    }
  }

  let totalPaid = 0;
  for (const p of payments) {
    totalPaid += Number(p.amount) || 0;
  }

  const netPayable = Math.max(0, totalCharges - advanceDeducted - totalPaid);

  return {
    totalQuantity: Math.round(totalQuantity * 100) / 100,
    totalCharges: Math.round(totalCharges * 100) / 100,
    advanceDeducted: Math.round(advanceDeducted * 100) / 100,
    totalPaid: Math.round(totalPaid * 100) / 100,
    netPayable: Math.round(netPayable * 100) / 100,
    daysPresent,
    daysAbsent,
    totalEmptyReturned,
    entryCount: entries.length,
  };
}
