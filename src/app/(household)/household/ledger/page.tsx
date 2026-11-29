'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useHousehold } from '@/components/household/HouseholdContext';
import { IndianRupee, Package, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthLabel, monthOf, shiftMonth } from '@/lib/dates';
import { formatQty } from '@/lib/persona';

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
    entryDate: string;
    quantity: number;
    unit: string;
    action: string;
    amountCalculated: number;
    loggedBy?: string;
  }>;
}

export default function HouseholdLedgerPage() {
  const { household } = useHousehold();
  const [activeMonth, setActiveMonth] = useState<string>(() => monthOf());
  const [vendors, setVendors] = useState<VendorWithLedger[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [loading, setLoading] = useState(true);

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

  const filteredVendors =
    selectedCategory === 'all' ? vendors : vendors.filter((v) => v.category === selectedCategory);

  const totalPayable = vendors.reduce((acc, v) => acc + (v.summary?.netPayable || 0), 0);
  const totalEntriesCount = vendors.reduce((acc, v) => acc + v.entries.length, 0);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl p-1.5 rounded-xl bg-blue-50 text-blue-700">📊</span>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Mahine Ka Doorstep Ledger & Tally
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {household.name} • Date-wise doorstep breakdown, advances, payments & jar balances
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-2xl p-1">
              <button
                onClick={() => setActiveMonth((m) => shiftMonth(m, -1))}
                className="p-1.5 rounded-xl hover:bg-white text-slate-600"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-extrabold text-slate-800 px-2 min-w-[110px] text-center">
                {monthLabel}
              </span>
              <button
                onClick={() => setActiveMonth((m) => shiftMonth(m, 1))}
                className="p-1.5 rounded-xl hover:bg-white text-slate-600"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 px-4 py-2.5 rounded-2xl text-center">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Total Logs</span>
              <span className="text-lg font-black text-slate-900">{totalEntriesCount}</span>
            </div>

            <div className="bg-blue-50 border border-blue-200/80 px-5 py-2.5 rounded-2xl text-right">
              <span className="text-[10px] font-bold uppercase tracking-wider block text-blue-500">
                Net Payable ({monthLabel.split(' ')[0]})
              </span>
              <span className="text-xl font-black flex items-center justify-end text-blue-600">
                <IndianRupee className="w-4 h-4" />
                {totalPayable.toFixed(0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button
          onClick={() => setSelectedCategory('all')}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            selectedCategory === 'all'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
          }`}
        >
          Sabhi Vendors ({vendors.length})
        </button>
        {vendors.map((v) => (
          <button
            key={v.id}
            onClick={() => setSelectedCategory(v.category)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
              selectedCategory === v.category
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span>{v.icon}</span>
            <span>{v.displayName.split(' ')[0]}</span>
          </button>
        ))}
      </div>

      {loading && <p className="text-xs text-slate-400 font-semibold">Loading {monthLabel} ledger...</p>}

      {/* Vendor Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredVendors.map((vendor) => (
          <div
            key={vendor.id}
            className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-xs flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <span
                    className="text-3xl p-2 rounded-2xl shadow-inner"
                    style={{ backgroundColor: `${vendor.color || '#3B82F6'}15` }}
                  >
                    {vendor.icon}
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">{vendor.displayName}</h2>
                    <p className="text-xs text-slate-500 font-medium">
                      Rate: ₹{vendor.unitRate}/{vendor.unit}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-xs font-black text-slate-900 block">
                    {formatQty(vendor.summary.totalQuantity)} {vendor.unit}
                  </span>
                  <span className="text-sm font-black text-blue-600">
                    ₹{vendor.summary.netPayable.toFixed(0)}
                  </span>
                  {(vendor.summary.advanceDeducted > 0 || vendor.summary.totalPaid > 0) && (
                    <span className="text-[10px] text-emerald-600 font-bold block">
                      (-₹{(vendor.summary.advanceDeducted + vendor.summary.totalPaid).toFixed(0)} paid/adv)
                    </span>
                  )}
                </div>
              </div>

              {vendor.category === 'water' && (
                <div className="mt-3 bg-cyan-50 border border-cyan-200/80 rounded-2xl p-3 flex items-center justify-between text-xs text-cyan-950 font-semibold">
                  <div className="flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-cyan-700" />
                    <span>Pending Empty Jars:</span>
                  </div>
                  <span className="font-extrabold text-cyan-900 bg-cyan-200 px-2.5 py-0.5 rounded-xl">
                    {vendor.jarDepositBalance} Jars
                  </span>
                </div>
              )}

              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    {monthLabel} Logs ({vendor.entries.length}):
                  </h4>
                  <Link
                    href={`/household/settle?vendorId=${vendor.id}&month=${activeMonth}`}
                    className="text-[10px] font-bold text-blue-600 hover:text-blue-800"
                  >
                    Settle →
                  </Link>
                </div>
                {vendor.entries.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">Is mahine koi entry nahi hai</p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {vendor.entries.map((e) => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between text-xs py-1.5 px-2 rounded-xl bg-slate-50 hover:bg-slate-100/80 transition-colors"
                      >
                        <span className="text-slate-500 font-medium">{e.entryDate}</span>
                        <div className="flex items-center gap-2 font-bold text-slate-800">
                          <span>
                            {e.action === 'absent'
                              ? 'Chhutti'
                              : e.action === 'skipped'
                              ? 'Skipped'
                              : e.action === 'returned'
                              ? 'Empty Jar Return'
                              : e.action === 'advance'
                              ? 'Advance'
                              : `${formatQty(e.quantity)} ${e.unit}`}
                          </span>
                          {e.action === 'advance' ? (
                            <span className="text-amber-600 font-extrabold">-₹{e.amountCalculated.toFixed(0)}</span>
                          ) : e.amountCalculated > 0 ? (
                            <span className="text-blue-600 font-extrabold">₹{e.amountCalculated.toFixed(0)}</span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
