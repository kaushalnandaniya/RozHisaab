'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useHousehold } from '@/components/household/HouseholdContext';
import {
  IndianRupee,
  Droplets,
  ChevronLeft,
  ChevronRight,
  Trash2,
  ArrowRight,
  Pencil,
  Download,
  Target,
  TrendingUp,
  Check,
  PieChart,
  Search,
  Calendar
} from 'lucide-react';
import { formatMonthLabel, monthOf, shiftMonth, todayISO } from '@/lib/dates';
import { formatQty } from '@/lib/persona';
import EntryEditorModal, { EditableEntry } from '@/components/EntryEditorModal';
import ConfirmDialog from '@/components/ConfirmDialog';
import HouseholdVendorCalendarModal from '@/components/HouseholdVendorCalendarModal';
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
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [editingEntry, setEditingEntry] = useState<EditableEntry | null>(null);
  const [calendarVendor, setCalendarVendor] = useState<VendorWithLedger | null>(null);
  const [entryToDelete, setEntryToDelete] = useState<{
    id: string;
    vendorName: string;
    entryDate: string;
    label: string;
    amount: number;
  } | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [monthlyBudget, setMonthlyBudget] = useState<number>(5000);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('5000');

  const monthLabel = formatMonthLabel(activeMonth);

  useEffect(() => {
    if (typeof window === 'undefined' || !household.syncCode) return;
    const saved = window.localStorage.getItem(`rozhisaab:budget:${household.syncCode}`);
    const parsed = saved ? parseFloat(saved) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      setMonthlyBudget(parsed);
      setBudgetDraft(String(Math.round(parsed)));
    } else {
      setMonthlyBudget(5000);
      setBudgetDraft('5000');
    }
  }, [household.syncCode]);

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(budgetDraft);
    if (!Number.isFinite(parsed) || parsed < 100) return;
    setMonthlyBudget(parsed);
    setEditingBudget(false);
    if (typeof window !== 'undefined' && household.syncCode) {
      window.localStorage.setItem(`rozhisaab:budget:${household.syncCode}`, String(Math.round(parsed)));
    }
    playSuccessChime();
    setToastMsg(`Monthly doorstep budget set to ₹${Math.round(parsed).toLocaleString('en-IN')}.`);
  };

  const handleExportCsv = () => {
    const csvCell = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows: string[] = [
      ['Date', 'Vendor', 'Category', 'Action', 'Quantity', 'Unit', 'Amount (INR)', 'Logged By', 'Notes'].map(csvCell).join(','),
    ];

    const flatEntries: Array<{
      entryDate: string;
      vendorName: string;
      category: string;
      action: string;
      quantity: number;
      unit: string;
      amount: number;
      loggedBy: string;
      notes: string;
    }> = [];

    for (const v of vendors) {
      for (const e of v.entries) {
        let notes = '';
        if (e.metadata) {
          try {
            const parsed = JSON.parse(e.metadata);
            const parts: string[] = [];
            if (parsed.emptyReturned) parts.push(`Empty jars returned: ${parsed.emptyReturned}`);
            if (parsed.notes) parts.push(String(parsed.notes));
            notes = parts.join(' | ');
          } catch {
            notes = '';
          }
        }
        flatEntries.push({
          entryDate: e.entryDate,
          vendorName: v.displayName,
          category: v.category,
          action: e.action,
          quantity: e.quantity,
          unit: e.unit,
          amount: e.amountCalculated,
          loggedBy: e.loggedBy || '',
          notes,
        });
      }
    }

    flatEntries.sort((a, b) => a.entryDate.localeCompare(b.entryDate));
    for (const r of flatEntries) {
      rows.push(
        [r.entryDate, r.vendorName, r.category, r.action, r.quantity, r.unit, r.amount.toFixed(2), r.loggedBy, r.notes]
          .map(csvCell)
          .join(',')
      );
    }

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rozhisaab-ledger-${(household.syncCode || 'home').toLowerCase()}-${activeMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    playSuccessChime();
    setToastMsg(`Exported ${flatEntries.length} ledger rows for ${monthLabel}.`);
  };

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

  const filteredVendors = (
    selectedCategory === 'all' ? vendors : vendors.filter((v) => v.category === selectedCategory)
  ).map((v) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return v;
    const vendorMatches = v.displayName.toLowerCase().includes(q) || v.category.toLowerCase().includes(q);
    if (vendorMatches) return v;
    return {
      ...v,
      entries: v.entries.filter((e) => {
        let notes = '';
        if (e.metadata) {
          try {
            notes = String(JSON.parse(e.metadata)?.notes || '');
          } catch {
            notes = '';
          }
        }
        return `${e.entryDate} ${e.action} ${e.loggedBy || ''} ${notes}`.toLowerCase().includes(q);
      }),
    };
  }).filter((v) => !searchQuery.trim() || v.entries.length > 0 || v.displayName.toLowerCase().includes(searchQuery.trim().toLowerCase()));

  const totalBilled = vendors.reduce((acc, v) => acc + (v.summary?.totalCharges || 0), 0);
  const totalPaidAndAdv = vendors.reduce(
    (acc, v) => acc + (v.summary?.advanceDeducted || 0) + (v.summary?.totalPaid || 0),
    0
  );
  const totalPayable = vendors.reduce((acc, v) => acc + (v.summary?.netPayable || 0), 0);
  const totalEntryCount = vendors.reduce((acc, v) => acc + v.entries.length, 0);

  const budgetPct = monthlyBudget > 0 ? Math.min(100, Math.round((totalBilled / monthlyBudget) * 100)) : 0;
  const overBudget = totalBilled > monthlyBudget;
  const todayStr = todayISO();
  const isCurrentMonth = activeMonth === monthOf(todayStr);
  const [yearNum, monthNum] = activeMonth.split('-').map(Number);
  const daysInMonth = yearNum && monthNum ? new Date(yearNum, monthNum, 0).getDate() : 30;
  const currentDayNum = Math.max(1, parseInt(todayStr.slice(8, 10), 10) || 1);
  const projectedMonthEnd = isCurrentMonth && totalBilled > 0 ? Math.round((totalBilled / currentDayNum) * daysInMonth) : null;

  const spendBreakdown = [...vendors]
    .filter((v) => (v.summary?.totalCharges || 0) > 0)
    .sort((a, b) => (b.summary?.totalCharges || 0) - (a.summary?.totalCharges || 0));

  return (
    <div className="space-y-6">
      {/* Top Header + Month Navigator + CSV Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Monthly Ledger
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {household.name} • Date-wise deliveries, budget insights &amp; net payable
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={totalEntryCount === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-200 text-xs font-bold text-slate-700 shadow-2xs transition-colors"
            title="Download monthly ledger as CSV"
          >
            <Download className="w-3.5 h-3.5 text-blue-600" />
            <span>Export CSV</span>
          </button>

          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-2xs">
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

      {/* Monthly Budget & Category Spend Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Budget Meter */}
        <div className="lg:col-span-5 surface-card rounded-3xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Target className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-xs font-extrabold text-slate-900">Monthly Doorstep Budget</h2>
                <p className="text-[11px] text-slate-500">{monthLabel} spend vs. target</p>
              </div>
            </div>

            {editingBudget ? (
              <form onSubmit={handleSaveBudget} className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={budgetDraft}
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  className="w-20 px-2 py-1 rounded-lg border border-blue-300 text-xs font-bold text-slate-900 bg-blue-50/40 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  aria-label="Monthly budget in rupees"
                />
                <button
                  type="submit"
                  className="p-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  title="Save budget"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setBudgetDraft(String(Math.round(monthlyBudget)));
                  setEditingBudget(true);
                }}
                className="text-xs font-bold text-slate-600 hover:text-blue-700 bg-slate-100 hover:bg-blue-50 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 transition-colors"
              >
                <span>₹{Math.round(monthlyBudget).toLocaleString('en-IN')}</span>
                <Pencil className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className={overBudget ? 'text-rose-700' : 'text-slate-700'}>
                ₹{Math.round(totalBilled).toLocaleString('en-IN')} spent ({Math.round((totalBilled / Math.max(1, monthlyBudget)) * 100)}%)
              </span>
              <span className={overBudget ? 'text-rose-600' : 'text-emerald-700'}>
                {overBudget
                  ? `₹${Math.round(totalBilled - monthlyBudget).toLocaleString('en-IN')} over`
                  : `₹${Math.round(monthlyBudget - totalBilled).toLocaleString('en-IN')} left`}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  overBudget
                    ? 'bg-rose-500'
                    : budgetPct >= 80
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          </div>

          {projectedMonthEnd !== null && (
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/70 rounded-xl px-3 py-2 text-[11px]">
              <span className="text-slate-600 font-semibold flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-blue-600" />
                Projected month-end pace
              </span>
              <span
                className={`font-extrabold tabular-nums ${
                  projectedMonthEnd > monthlyBudget ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                ~₹{projectedMonthEnd.toLocaleString('en-IN')}
              </span>
            </div>
          )}
        </div>

        {/* Category Spend Breakdown */}
        <div className="lg:col-span-7 surface-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <PieChart className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-xs font-extrabold text-slate-900">Spend Breakdown by Vendor</h2>
                <p className="text-[11px] text-slate-500">Click a vendor to filter logs below</p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-slate-400">
              {totalEntryCount} log{totalEntryCount === 1 ? '' : 's'}
            </span>
          </div>

          {spendBreakdown.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center bg-slate-50 rounded-2xl">
              No billed entries in {monthLabel} yet. Log a delivery to see your category breakdown.
            </p>
          ) : (
            <div className="space-y-2.5">
              {spendBreakdown.map((v) => {
                const share = totalBilled > 0 ? Math.round((v.summary.totalCharges / totalBilled) * 100) : 0;
                const isSelected = selectedCategory === v.category;
                return (
                  <button
                    type="button"
                    key={v.id}
                    onClick={() => setSelectedCategory(isSelected ? 'all' : v.category)}
                    className={`w-full text-left p-2 rounded-xl transition-colors ${
                      isSelected ? 'bg-blue-50 ring-1 ring-blue-200' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5 truncate">
                        <span>{v.icon}</span>
                        <span className="truncate">{v.displayName.split('(')[0].trim()}</span>
                        <span className="text-[11px] font-semibold text-slate-400">
                          ({formatQty(v.summary.totalQuantity)} {v.unit})
                        </span>
                      </span>
                      <span className="font-extrabold text-slate-900 tabular-nums flex-shrink-0 ml-2">
                        ₹{v.summary.totalCharges.toFixed(0)}{' '}
                        <span className="text-[11px] font-semibold text-slate-400">({share}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(4, share)}%`,
                          backgroundColor: v.color || '#3B82F6',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Search + Category Filter Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative sm:w-64 flex-shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes, member or date..."
            className="w-full pl-9 pr-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 shadow-2xs"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0 scrollbar-none flex-1">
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
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5" aria-label="Loading ledger">
          {[1, 2, 3].map((n) => (
            <div key={n} className="surface-card rounded-3xl p-5 animate-pulse space-y-4">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <div className="w-11 h-11 rounded-2xl bg-slate-100" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 bg-slate-200 rounded-lg w-3/4" />
                  <div className="h-3 bg-slate-100 rounded-lg w-1/2" />
                </div>
              </div>
              <div className="space-y-2">
                <div className="h-8 bg-slate-100 rounded-xl" />
                <div className="h-8 bg-slate-100 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Vendor Ledger Cards */}
      <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 ${loading ? 'hidden' : ''}`}>
        {filteredVendors.map((vendor) => (
          <div
            key={vendor.id}
            className="surface-card rounded-3xl p-5 flex flex-col justify-between gap-4"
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
                            onClick={() =>
                              setEntryToDelete({
                                id: e.id,
                                vendorName: vendor.displayName,
                                entryDate: e.entryDate,
                                label:
                                  e.action === 'absent'
                                    ? 'Leave'
                                    : e.action === 'skipped'
                                    ? 'Skipped'
                                    : e.action === 'returned'
                                    ? 'Jar Return'
                                    : e.action === 'advance'
                                    ? 'Advance'
                                    : `${formatQty(e.quantity)} ${e.unit}`,
                                amount: e.amountCalculated,
                              })
                            }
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

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalendarVendor(vendor)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Visit Calendar</span>
              </button>
              <Link
                href={`/household/settle?vendorId=${vendor.id}&month=${activeMonth}`}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-blue-600 text-slate-800 hover:text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Settle Bill</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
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

      {calendarVendor && (
        <HouseholdVendorCalendarModal
          vendor={calendarVendor}
          householdName={household.name}
          activeMemberName={activeMember.name}
          initialMonth={activeMonth}
          isOpen={Boolean(calendarVendor)}
          onClose={() => setCalendarVendor(null)}
          onDataChanged={() => fetchVendors(activeMonth)}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(entryToDelete)}
        title="Delete Ledger Entry?"
        description={
          entryToDelete
            ? `Remove ${entryToDelete.vendorName} (${entryToDelete.entryDate}) from ${monthLabel}.`
            : ''
        }
        summaryLeft={entryToDelete?.label}
        summaryRight={entryToDelete ? `₹${entryToDelete.amount.toFixed(0)}` : ''}
        confirmLabel="Delete Entry"
        onCancel={() => setEntryToDelete(null)}
        onConfirm={async () => {
          if (!entryToDelete) return;
          const id = entryToDelete.id;
          setEntryToDelete(null);
          await handleDeleteEntry(id);
        }}
      />

      {toastMsg && (
        <UndoToast message={toastMsg} onDismiss={() => setToastMsg(null)} durationSeconds={4} />
      )}
    </div>
  );
}
