'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useHousehold } from '@/components/household/HouseholdContext';
import { IndianRupee, Droplets, ChevronLeft, ChevronRight, Trash2, ArrowRight, Pencil } from 'lucide-react';
import { formatMonthLabel, monthOf, shiftMonth, todayISO } from '@/lib/dates';
import { formatQty } from '@/lib/persona';
import EntryEditorModal, { EditableEntry } from '@/components/EntryEditorModal';
import UndoToast from '@/components/UndoToast';
import { playSuccessChime, playUndoChime } from '@/lib/chime';

interface VendorWithLedger {
  id: string;
  category: string;
  displayName: string;
  unit: string;
  unitRate: number;
  jarDepositBalance: number;
  icon?: string;
  color?: string;
  summary: {
    totalQuantity: number;
    totalCharges: number;
    advanceDeducted: number;
    totalPaid: number;
    netPayable: number;
    daysAbsent: number;
    entryCount: number;
  };
  entries: Array<{
    id: string;
    vendorId?: string;
    entryDate: string;
    quantity: number;
    unit: string;
    action: string;
    amountCalculated: number;
    metadata?: string | null;
    loggedBy?: string;
  }>;
}

export default function HouseholdLedgerPage() {
  const { household, activeMember } = useHousehold();
  const [activeMonth, setActiveMonth] = useState<string>(() => monthOf());
  const [vendors, setVendors] = useState<VendorWithLedger[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [editingEntry, setEditingEntry] = useState<EditableEntry | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const monthLabel = formatMonthLabel(activeMonth);

  const fetchVendors = useCallback(async (monthStr: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/household/vendors?month=${monthStr}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.vendors) setVendors(data.vendors);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVendors(activeMonth);
  }, [household.id, activeMonth, fetchVendors]);

  const handleDeleteEntry = async (entryId: string) => {
    const res = await fetch(`/api/household/entries?id=${entryId}`, { method: 'DELETE' });
    if (res.ok) {
      playUndoChime();
      setToastMsg('Entry deleted.');
      await fetchVendors(activeMonth);
    }
  };

  const handleSaveEditedEntry = async (payload: {
    id?: string;
    vendorId: string;
    vendorCategory: string;
    vendorName: string;
    entryDate: string;
    quantity: number;
    unit: string;
    action: string;
    emptyReturned?: number;
    advanceAmount?: number;
    notes?: string;
  }) => {
    try {
      const res = await fetch('/api/household/entries', {
        method: payload.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, loggedBy: activeMember.name }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Update failed' };
      playSuccessChime();
      setToastMsg('Ledger entry updated.');
      await fetchVendors(activeMonth);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error while updating entry.' };
    }
  };

  const filteredVendors =
    selectedCategory === 'all' ? vendors : vendors.filter((v) => v.category === selectedCategory);

  const totalBilled = vendors.reduce((acc, v) => acc + (v.summary?.totalCharges || 0), 0);
  const totalPaidAndAdv = vendors.reduce(
    (acc, v) => acc + (v.summary?.advanceDeducted || 0) + (v.summary?.totalPaid || 0),
    0
  );
  const totalPayable = vendors.reduce((acc, v) => acc + (v.summary?.netPayable || 0), 0);

  return (
    <div className="space-y-6">
      {/* Top Header + Month Navigator */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Monthly Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {household.name} • Date-wise deliveries, advances &amp; net payable
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-2xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveMonth((m) => shiftMonth(m, -1))}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600"
            title="Previous Month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-extrabold text-slate-900 px-3 min-w-[110px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={() => setActiveMonth((m) => shiftMonth(m, 1))}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600"
            title="Next Month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3 Clean Summary Totals */}
      <div className="grid grid-cols-3 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 block">Total Billed</span>
          <span className="text-xl font-extrabold text-slate-900 tabular-nums flex items-center mt-0.5">
            <IndianRupee className="w-4 h-4" />
            {totalBilled.toFixed(0)}
          </span>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 block">Paid / Advance</span>
          <span className="text-xl font-extrabold text-emerald-700 tabular-nums flex items-center mt-0.5">
            <IndianRupee className="w-4 h-4" />
            {totalPaidAndAdv.toFixed(0)}
          </span>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 shadow-2xs">
          <span className="text-xs font-semibold text-blue-700 block">Net Payable</span>
          <span className="text-xl font-extrabold text-blue-700 tabular-nums flex items-center mt-0.5">
            <IndianRupee className="w-4 h-4" />
            {totalPayable.toFixed(0)}
          </span>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            selectedCategory === 'all'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
          }`}
        >
          All Vendors ({vendors.length})
        </button>
        {vendors.map((v) => (
          <button
            type="button"
            key={v.id}
            onClick={() => setSelectedCategory(v.category)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              selectedCategory === v.category
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span>{v.icon}</span>
            <span>{v.displayName.split('(')[0].trim()}</span>
          </button>
        ))}
      </div>

      {loading && <p className="text-xs text-slate-400 font-semibold">Loading {monthLabel} ledger...</p>}

      {/* Vendor Ledger Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredVendors.map((vendor) => (
          <div
            key={vendor.id}
            className="bg-white border border-slate-200/90 rounded-3xl p-5 shadow-2xs flex flex-col justify-between gap-4"
          >
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="text-2xl w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: `${vendor.color || '#3B82F6'}18` }}
                  >
                    {vendor.icon}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-slate-900 truncate">{vendor.displayName}</h2>
                    <p className="text-xs text-slate-500">
                      ₹{vendor.unitRate}/{vendor.unit} • {formatQty(vendor.summary.totalQuantity)} {vendor.unit}
                    </p>
                  </div>
                </div>

                <div className="text-right flex-shrink-0">
                  <span className="text-base font-extrabold text-blue-700 tabular-nums block">
                    ₹{vendor.summary.netPayable.toFixed(0)}
                  </span>
                  {(vendor.summary.advanceDeducted > 0 || vendor.summary.totalPaid > 0) && (
                    <span className="text-[11px] text-emerald-700 font-semibold block tabular-nums">
                      -₹{(vendor.summary.advanceDeducted + vendor.summary.totalPaid).toFixed(0)} paid
                    </span>
                  )}
                </div>
              </div>

              {vendor.category === 'water' && (
                <div className="bg-cyan-50 border border-cyan-200/80 rounded-xl px-3 py-2 flex items-center justify-between text-xs text-cyan-950 font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-cyan-700" />
                    Empty Jars at Home
                  </span>
                  <span className="font-extrabold text-cyan-900">{vendor.jarDepositBalance}</span>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    Logs ({vendor.entries.length})
                  </span>
                  {vendor.summary.daysAbsent > 0 && (
                    <span className="text-[11px] font-semibold text-amber-700">
                      {vendor.summary.daysAbsent} leave(s)
                    </span>
                  )}
                </div>

                {vendor.entries.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3 text-center bg-slate-50 rounded-xl">
                    No entries for {monthLabel}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {vendor.entries.map((e) => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between gap-2 text-xs py-2 px-2.5 rounded-xl bg-slate-50 hover:bg-slate-100/80 transition-colors group"
                      >
                        <div className="min-w-0">
                          <span className="text-slate-500 font-mono text-[11px]">{e.entryDate.slice(5)}</span>
                          <span className="font-bold text-slate-800 ml-2">
                            {e.action === 'absent'
                              ? 'Leave'
                              : e.action === 'skipped'
                              ? 'Skipped'
                              : e.action === 'returned'
                              ? 'Jar Return'
                              : e.action === 'advance'
                              ? 'Advance'
                              : `${formatQty(e.quantity)} ${e.unit}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          {e.action === 'advance' ? (
                            <span className="text-amber-700 font-bold tabular-nums">-₹{e.amountCalculated.toFixed(0)}</span>
                          ) : e.amountCalculated > 0 ? (
                            <span className="text-slate-900 font-bold tabular-nums">₹{e.amountCalculated.toFixed(0)}</span>
                          ) : null}
                          <button
                            type="button"
                            onClick={() =>
                              setEditingEntry({
                                id: e.id,
                                vendorId: e.vendorId || vendor.id,
                                entryDate: e.entryDate,
                                quantity: e.quantity,
                                unit: e.unit,
                                action: e.action,
                                amountCalculated: e.amountCalculated,
                                metadata: e.metadata,
                              })
                            }
                            className="p-1 text-slate-300 hover:text-blue-600 rounded-lg opacity-70 group-hover:opacity-100 transition-all"
                            title="Edit entry"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(e.id)}
                            className="p-1 text-slate-300 hover:text-rose-600 rounded-lg opacity-70 group-hover:opacity-100 transition-all"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <Link
              href={`/household/settle?vendorId=${vendor.id}&month=${activeMonth}`}
              className="w-full py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-blue-600 text-slate-800 hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Settle &amp; Share Bill</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ))}
      </div>

      <EntryEditorModal
        isOpen={Boolean(editingEntry)}
        vendors={vendors}
        defaultDate={editingEntry?.entryDate || todayISO()}
        initialEntry={editingEntry}
        activeMemberName={activeMember.name}
        onClose={() => setEditingEntry(null)}
        onSave={handleSaveEditedEntry}
      />

      {toastMsg && (
        <UndoToast message={toastMsg} onDismiss={() => setToastMsg(null)} durationSeconds={4} />
      )}
    </div>
  );
}
