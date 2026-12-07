'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  X,
  Calendar as CalendarIcon,
  IndianRupee,
  ChevronLeft,
  ChevronRight,
  Check,
  Trash2,
  Send,
  ExternalLink,
  Droplets,
  Receipt
} from 'lucide-react';
import { playSuccessChime, playUndoChime } from '@/lib/chime';
import {
  daysInMonth,
  firstWeekdayMondayBased,
  formatMonthLabel,
  monthOf,
  shiftMonth,
  todayISO
} from '@/lib/dates';
import { formatCategoryLabel, formatQty } from '@/lib/persona';

export interface HouseholdCalendarVendor {
  id: string;
  category: string;
  displayName: string;
  unit: string;
  unitRate: number;
  jarDepositBalance?: number;
  vendorPhone?: string | null;
  icon?: string;
  color?: string;
}

interface DoorstepEntryItem {
  id: string;
  vendorId: string;
  entryDate: string;
  quantity: number;
  unit: string;
  action: string;
  amountCalculated: number;
  metadata?: string | null;
  loggedBy?: string;
}

interface VendorMonthData {
  vendor: HouseholdCalendarVendor;
  entries: DoorstepEntryItem[];
  summary: {
    totalQuantity: number;
    totalCharges: number;
    advanceDeducted: number;
    totalPaid: number;
    netPayable: number;
    daysAbsent: number;
    daysPresent: number;
    totalEmptyReturned: number;
    entryCount: number;
  };
}

interface DaySummary {
  entryIds: string[];
  visitEntryIds: string[];
  quantity: number;
  amount: number;
  emptyReturned: number;
  advanceAmount: number;
  isAbsent: boolean;
  isSkipped: boolean;
  isReturnedOnly: boolean;
}

interface HouseholdVendorCalendarModalProps {
  vendor: HouseholdCalendarVendor;
  householdName?: string;
  activeMemberName?: string;
  initialMonth?: string;
  isOpen: boolean;
  onClose: () => void;
  onDataChanged?: () => Promise<void> | void;
}

function parseMeta(raw: string | null | undefined): { emptyReturned: number; advanceAmount: number } {
  if (!raw) return { emptyReturned: 0, advanceAmount: 0 };
  try {
    const obj = JSON.parse(raw);
    return {
      emptyReturned: Number(obj?.emptyReturned) || 0,
      advanceAmount: Number(obj?.advanceAmount) || 0,
    };
  } catch {
    return { emptyReturned: 0, advanceAmount: 0 };
  }
}

function shortUnitLabel(category: string, unit: string): string {
  switch (category) {
    case 'milk':
      return 'L';
    case 'water':
      return 'C';
    case 'laundry':
      return 'pcs';
    case 'tiffin':
      return 'M';
    case 'maid':
      return 'd';
    default:
      return unit === 'litres' ? 'L' : unit === 'cans' ? 'C' : unit;
  }
}

export default function HouseholdVendorCalendarModal({
  vendor,
  householdName = 'Household',
  activeMemberName,
  initialMonth,
  isOpen,
  onClose,
  onDataChanged,
}: HouseholdVendorCalendarModalProps) {
  const [activeMonth, setActiveMonth] = useState<string>(() => initialMonth || monthOf());
  const [monthData, setMonthData] = useState<VendorMonthData | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [customQty, setCustomQty] = useState<string>('');
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveMonth(initialMonth || monthOf());
      setSelectedDay(null);
    }
  }, [isOpen, vendor.id, initialMonth]);

  const fetchVendorMonth = useCallback(
    async (monthStr: string) => {
      if (!vendor.id) return;
      setLoadingMonth(true);
      try {
        const res = await fetch(`/api/household/vendors?month=${encodeURIComponent(monthStr)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        const found = Array.isArray(data?.vendors)
          ? data.vendors.find((v: any) => v.id === vendor.id)
          : null;
        if (found) {
          setMonthData({
            vendor: {
              id: found.id,
              category: found.category,
              displayName: found.displayName,
              unit: found.unit,
              unitRate: found.unitRate,
              jarDepositBalance: found.jarDepositBalance,
              vendorPhone: found.vendorPhone,
              icon: found.icon,
              color: found.color,
            },
            entries: Array.isArray(found.entries) ? found.entries : [],
            summary: found.summary || {
              totalQuantity: 0,
              totalCharges: 0,
              advanceDeducted: 0,
              totalPaid: 0,
              netPayable: 0,
              daysAbsent: 0,
              daysPresent: 0,
              totalEmptyReturned: 0,
              entryCount: 0,
            },
          });
        }
      } catch (e) {
        console.error('Failed to fetch vendor calendar month:', e);
      } finally {
        setLoadingMonth(false);
      }
    },
    [vendor.id]
  );

  useEffect(() => {
    if (isOpen) {
      void fetchVendorMonth(activeMonth);
    }
  }, [isOpen, activeMonth, fetchVendorMonth]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUpdating) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isUpdating, onClose]);

  if (!isOpen) return null;

  const activeVendor = monthData?.vendor || vendor;
  const entries = monthData?.entries || [];
  const summary = monthData?.summary;

  const todayStr = todayISO();
  const totalDays = daysInMonth(activeMonth);
  const leadingEmptySlots = firstWeekdayMondayBased(activeMonth);
  const monthLabel = formatMonthLabel(activeMonth);
  const unitTag = shortUnitLabel(activeVendor.category, activeVendor.unit);

  const dayMap: Record<number, DaySummary> = {};
  const prefix = `${activeMonth}-`;

  for (const e of entries) {
    if (!e.entryDate.startsWith(prefix)) continue;
    const dayNum = parseInt(e.entryDate.slice(8, 10), 10);
    if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > totalDays) continue;

    const meta = parseMeta(e.metadata);
    const isVisit = e.action !== 'advance';
    const cur = dayMap[dayNum] || {
      entryIds: [],
      visitEntryIds: [],
      quantity: 0,
      amount: 0,
      emptyReturned: 0,
      advanceAmount: 0,
      isAbsent: false,
      isSkipped: false,
      isReturnedOnly: false,
    };

    cur.entryIds.push(e.id);
    if (isVisit) cur.visitEntryIds.push(e.id);

    if (e.action === 'advance') {
      cur.advanceAmount += e.amountCalculated || meta.advanceAmount || 0;
    } else if (e.action === 'absent') {
      cur.isAbsent = cur.quantity === 0;
    } else if (e.action === 'skipped') {
      cur.isSkipped = cur.quantity === 0;
    } else if (e.action === 'returned') {
      cur.emptyReturned += meta.emptyReturned || e.quantity || 1;
      cur.isReturnedOnly = cur.quantity === 0;
    } else {
      cur.quantity += e.quantity;
      cur.amount += e.amountCalculated;
      cur.emptyReturned += meta.emptyReturned;
      cur.isAbsent = false;
      cur.isSkipped = false;
      cur.isReturnedOnly = false;
    }

    dayMap[dayNum] = cur;
  }

  let computedVisits = 0;
  let computedAbsent = 0;
  let computedQty = 0;
  let computedCharges = 0;

  for (let d = 1; d <= totalDays; d++) {
    const cell = dayMap[d];
    if (!cell) continue;
    if (cell.quantity > 0) {
      computedVisits += 1;
      computedQty += cell.quantity;
      computedCharges += cell.amount;
    } else if (cell.isAbsent || cell.isSkipped) {
      computedAbsent += 1;
    }
  }

  const displayVisits = summary ? summary.daysPresent : computedVisits;
  const displayAbsent = summary ? summary.daysAbsent : computedAbsent;
  const displayQty = summary ? summary.totalQuantity : computedQty;
  const displayNetPayable = summary ? summary.netPayable : computedCharges;
  const displayPaidAdv = summary ? summary.advanceDeducted + summary.totalPaid : 0;

  const defaultCustomQty =
    activeVendor.category === 'milk' ? '1.5' : activeVendor.category === 'laundry' ? '4' : '1';

  const handleDayClick = (day: number) => {
    if (selectedDay === day) {
      setSelectedDay(null);
      return;
    }
    setSelectedDay(day);
    const existing = dayMap[day];
    setCustomQty(existing && existing.quantity > 0 ? String(existing.quantity) : defaultCustomQty);
  };

  const handleQuickLogDay = async (
    day: number,
    payload: {
      quantity: number;
      action: 'received' | 'given' | 'absent' | 'skipped' | 'returned';
      emptyReturned?: number;
      replaceExistingVisits?: boolean;
    }
  ) => {
    setIsUpdating(true);
    try {
      const dateStr = `${activeMonth}-${String(day).padStart(2, '0')}`;
      const existing = dayMap[day];

      if (payload.replaceExistingVisits && existing && existing.visitEntryIds.length > 0) {
        await fetch(`/api/household/entries?ids=${encodeURIComponent(existing.visitEntryIds.join(','))}`, {
          method: 'DELETE',
        });
      }

      const res = await fetch('/api/household/entries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: activeVendor.id,
          vendorCategory: activeVendor.category,
          vendorName: activeVendor.displayName,
          entryDate: dateStr,
          quantity: payload.quantity,
          unit: activeVendor.unit,
          action: payload.action,
          emptyReturned: payload.emptyReturned,
          loggedBy: activeMemberName,
          rawTranscript: 'Monthly visit calendar log',
        }),
      });

      if (res.ok) {
        playSuccessChime();
        setSelectedDay(null);
        await fetchVendorMonth(activeMonth);
        await onDataChanged?.();
      }
    } catch (e) {
      console.error('Calendar log failed:', e);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleClearDay = async (day: number) => {
    const existing = dayMap[day];
    if (!existing || existing.visitEntryIds.length === 0) return;

    setIsUpdating(true);
    try {
      const res = await fetch(
        `/api/household/entries?ids=${encodeURIComponent(existing.visitEntryIds.join(','))}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        playUndoChime();
        setSelectedDay(null);
        await fetchVendorMonth(activeMonth);
        await onDataChanged?.();
      }
    } catch (e) {
      console.error('Calendar clear failed:', e);
    } finally {
      setIsUpdating(false);
    }
  };

  const getQuickVisitPresets = (
    day: number
  ): Array<{
    label: string;
    tone?: 'primary' | 'amber' | 'cyan';
    payload: {
      quantity: number;
      action: 'received' | 'given' | 'absent' | 'skipped' | 'returned';
      emptyReturned?: number;
      replaceExistingVisits?: boolean;
    };
  }> => {
    switch (activeVendor.category) {
      case 'milk':
        return [
          { label: '1 L', tone: 'primary', payload: { quantity: 1, action: 'received', replaceExistingVisits: true } },
          { label: '1.5 L', tone: 'primary', payload: { quantity: 1.5, action: 'received', replaceExistingVisits: true } },
          { label: '2 L', payload: { quantity: 2, action: 'received', replaceExistingVisits: true } },
          { label: 'Skipped', tone: 'amber', payload: { quantity: 0, action: 'skipped', replaceExistingVisits: true } },
        ];
      case 'water':
        return [
          { label: '1 Can', tone: 'primary', payload: { quantity: 1, action: 'received', replaceExistingVisits: true } },
          { label: '2 Cans', tone: 'primary', payload: { quantity: 2, action: 'received', replaceExistingVisits: true } },
          { label: '↩️ Return 1 Jar', tone: 'cyan', payload: { quantity: 0, action: 'returned', emptyReturned: 1 } },
          { label: 'Skipped', tone: 'amber', payload: { quantity: 0, action: 'skipped', replaceExistingVisits: true } },
        ];
      case 'laundry':
        return [
          { label: '2 pcs', tone: 'primary', payload: { quantity: 2, action: 'given', replaceExistingVisits: true } },
          { label: '4 pcs', tone: 'primary', payload: { quantity: 4, action: 'given', replaceExistingVisits: true } },
          { label: '6 pcs', payload: { quantity: 6, action: 'given', replaceExistingVisits: true } },
          { label: 'Skipped', tone: 'amber', payload: { quantity: 0, action: 'skipped', replaceExistingVisits: true } },
        ];
      case 'maid':
        return [
          { label: '✓ Visit / Present', tone: 'primary', payload: { quantity: 1, action: 'received', replaceExistingVisits: true } },
          { label: 'Leave (Chhutti)', tone: 'amber', payload: { quantity: 0, action: 'absent', replaceExistingVisits: true } },
        ];
      case 'tiffin':
        return [
          { label: '1 Meal', tone: 'primary', payload: { quantity: 1, action: 'received', replaceExistingVisits: true } },
          { label: '2 Meals', tone: 'primary', payload: { quantity: 2, action: 'received', replaceExistingVisits: true } },
          { label: 'Skipped', tone: 'amber', payload: { quantity: 0, action: 'skipped', replaceExistingVisits: true } },
        ];
      default:
        return [
          { label: '✓ Visit / Done', tone: 'primary', payload: { quantity: 1, action: 'received', replaceExistingVisits: true } },
          { label: 'Leave / Skip', tone: 'amber', payload: { quantity: 0, action: 'absent', replaceExistingVisits: true } },
        ];
    }
    void day;
  };

  const generateWhatsAppVisitSlip = () => {
    const shortMonth = monthLabel.split(' ')[0].slice(0, 3);
    const lines: string[] = [
      `🙏 *Namaste ${activeVendor.displayName}*,`,
      `*${householdName} — ${monthLabel} Visit & Bill Summary* 📋`,
      `-----------------------------------`,
    ];

    let rowCount = 0;
    for (let d = 1; d <= totalDays; d++) {
      const cell = dayMap[d];
      if (!cell) continue;
      rowCount += 1;
      const dayStr = String(d).padStart(2, '0');
      if (cell.isAbsent) {
        lines.push(`${dayStr} ${shortMonth}: 🏖️ Chhutti / Leave`);
      } else if (cell.isSkipped) {
        lines.push(`${dayStr} ${shortMonth}: ⏭️ Skipped`);
      } else if (cell.isReturnedOnly) {
        lines.push(`${dayStr} ${shortMonth}: ↩️ ${cell.emptyReturned} Khali Jar Returned`);
      } else if (cell.quantity > 0) {
        const jarNote = cell.emptyReturned > 0 ? ` (↩️ ${cell.emptyReturned} jar)` : '';
        lines.push(
          `${dayStr} ${shortMonth}: ${activeVendor.icon || '📦'} ${formatQty(cell.quantity)} ${activeVendor.unit}${jarNote}`
        );
      }
    }

    if (rowCount === 0) {
      lines.push(`No visits logged yet for ${monthLabel}.`);
    }

    lines.push(`-----------------------------------`);
    lines.push(`📊 *Total:* ${formatQty(displayQty)} ${activeVendor.unit} (${displayVisits} visits)`);
    if (displayAbsent > 0) lines.push(`🏖️ *Leaves:* ${displayAbsent} day(s)`);
    if (displayPaidAdv > 0) lines.push(`✅ *Paid / Advance:* ₹${displayPaidAdv.toFixed(0)}`);
    lines.push(`💰 *Net Payable:* ₹${displayNetPayable.toFixed(0)}`);
    lines.push(`\n_Tracked via RozHisaab Ghar Ledger_`);

    const cleanPhone = activeVendor.vendorPhone ? activeVendor.vendorPhone.replace(/[^0-9]/g, '') : '';
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="household-visit-calendar-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isUpdating) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto animate-modal-pop">
        {/* Refined Header */}
        <div className="p-5 sm:p-6 border-b border-slate-100 bg-gradient-to-br from-blue-50/80 via-white to-slate-50">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-2xl w-11 h-11 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center flex-shrink-0">
                {activeVendor.icon || '📦'}
              </span>
              <div className="min-w-0">
                <h2 id="household-visit-calendar-title" className="text-lg font-extrabold text-slate-900 truncate">
                  {activeVendor.displayName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatCategoryLabel(activeVendor.category)} • ₹{activeVendor.unitRate}/{activeVendor.unit}
                  {activeVendor.category === 'water' && typeof activeVendor.jarDepositBalance === 'number' && (
                    <span className="ml-2 inline-flex items-center gap-1 text-cyan-700 font-bold">
                      • <Droplets className="w-3 h-3" /> {activeVendor.jarDepositBalance} empty jars at home
                    </span>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isUpdating}
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors flex-shrink-0"
              aria-label="Close calendar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 4 Clear Monthly Visit Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 text-xs">
            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">Visits / Supply</span>
              <span className="text-sm font-extrabold text-blue-700 tabular-nums">
                {formatQty(displayQty)} {unitTag} ({displayVisits}d)
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">Leaves / Skip</span>
              <span className="text-sm font-extrabold text-amber-600 tabular-nums">{displayAbsent} days</span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">Paid / Advance</span>
              <span className="text-sm font-extrabold text-emerald-700 tabular-nums flex items-center">
                <IndianRupee className="w-3.5 h-3.5" />
                {displayPaidAdv.toFixed(0)}
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">Net Payable</span>
              <span className="text-sm font-extrabold text-slate-900 tabular-nums flex items-center">
                <IndianRupee className="w-3.5 h-3.5 text-blue-600" />
                {displayNetPayable.toFixed(0)}
              </span>
            </div>
          </div>
        </div>

        {/* Monthly Calendar Grid */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
              <button
                type="button"
                onClick={() => {
                  setSelectedDay(null);
                  setActiveMonth((m) => shiftMonth(m, -1));
                }}
                className="p-1.5 rounded-lg hover:bg-white text-slate-700"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-extrabold text-slate-800 px-2 flex items-center gap-1.5">
                <CalendarIcon className="w-3.5 h-3.5 text-blue-600" />
                <span>{monthLabel}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedDay(null);
                  setActiveMonth((m) => shiftMonth(m, 1));
                }}
                className="p-1.5 rounded-lg hover:bg-white text-slate-700"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <span className="text-xs text-slate-500 font-medium">
              {loadingMonth ? 'Syncing month...' : 'Tap any date to log or edit visit'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-300" />
              Visit / Delivered
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-300" />
              Leave / Skipped
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-cyan-100 border border-cyan-300" />
              Jar Return
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              Today
            </span>
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dayName) => (
              <div key={dayName} className="text-center text-[11px] font-bold text-slate-400 py-1">
                {dayName}
              </div>
            ))}

            {Array.from({ length: leadingEmptySlots }).map((_, i) => (
              <div key={`empty-${i}`} className="min-h-[54px] sm:min-h-[60px]" />
            ))}

            {Array.from({ length: totalDays }).map((_, i) => {
              const day = i + 1;
              const dateIso = `${activeMonth}-${String(day).padStart(2, '0')}`;
              const cell = dayMap[day];
              const isToday = dateIso === todayStr;
              const isFuture = dateIso > todayStr;
              const isSelected = selectedDay === day;

              let label = '—';
              if (cell) {
                if (cell.isAbsent) label = 'Leave';
                else if (cell.isSkipped) label = 'Skip';
                else if (cell.isReturnedOnly) label = `↩${cell.emptyReturned}`;
                else if (cell.quantity > 0) {
                  label = activeVendor.category === 'maid' ? '✓' : `${formatQty(cell.quantity)}${unitTag === 'L' || unitTag === 'C' ? unitTag : ` ${unitTag}`}`;
                }
              }

              return (
                <button
                  key={day}
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleDayClick(day)}
                  className={`w-full p-1.5 sm:p-2 rounded-xl border text-center transition-all flex flex-col items-center justify-between min-h-[54px] sm:min-h-[60px] ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/40'
                      : isToday
                      ? 'border-blue-500 bg-blue-50/70'
                      : cell?.isAbsent || cell?.isSkipped
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : cell?.isReturnedOnly
                      ? 'border-cyan-200 bg-cyan-50 text-cyan-900'
                      : cell && cell.quantity > 0
                      ? 'border-blue-200/80 bg-white hover:border-blue-300 text-slate-900'
                      : isFuture
                      ? 'border-slate-100 bg-slate-50/50 text-slate-400'
                      : 'border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-100 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className={`text-[10px] font-mono font-bold ${isToday ? 'text-blue-700' : 'text-slate-400'}`}>
                      {day}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {cell && cell.advanceAmount > 0 && (
                        <span className="text-[9px] font-black text-amber-700" title={`₹${cell.advanceAmount} advance`}>
                          ₹
                        </span>
                      )}
                      {cell && cell.emptyReturned > 0 && !cell.isReturnedOnly && (
                        <span className="text-[9px] font-black text-cyan-700" title={`${cell.emptyReturned} empty jar returned`}>
                          ↩
                        </span>
                      )}
                      {isToday && <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />}
                    </div>
                  </div>

                  <span
                    className={`text-[11px] font-bold tabular-nums my-auto ${
                      cell?.isAbsent || cell?.isSkipped
                        ? 'text-amber-700'
                        : cell?.isReturnedOnly
                        ? 'text-cyan-800'
                        : cell && cell.quantity > 0
                        ? 'text-blue-800 font-extrabold'
                        : 'text-slate-300'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Anchored Selected Day Visit Editor */}
          {selectedDay !== null && (
            <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-3 animate-fade-in">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-extrabold">
                    Log Visit — {String(selectedDay).padStart(2, '0')} {monthLabel}
                  </span>
                  {dayMap[selectedDay]?.advanceAmount ? (
                    <span className="ml-2 text-[11px] font-bold text-amber-300">
                      (₹{dayMap[selectedDay].advanceAmount.toFixed(0)} cash advance logged)
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {getQuickVisitPresets(selectedDay).map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleQuickLogDay(selectedDay, preset.payload)}
                    className={`px-3 py-2 text-xs font-bold rounded-xl transition-colors ${
                      preset.tone === 'amber'
                        ? 'bg-amber-600 hover:bg-amber-500 text-white'
                        : preset.tone === 'cyan'
                        ? 'bg-cyan-600 hover:bg-cyan-500 text-white'
                        : preset.tone === 'primary'
                        ? 'bg-blue-600 hover:bg-blue-500 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}

                {dayMap[selectedDay] && dayMap[selectedDay].visitEntryIds.length > 0 && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleClearDay(selectedDay)}
                    className="px-3 py-2 text-xs font-bold bg-rose-600/85 hover:bg-rose-600 rounded-xl flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Day</span>
                  </button>
                )}

                {activeVendor.category !== 'maid' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsed = parseFloat(customQty);
                      if (Number.isFinite(parsed) && parsed >= 0) {
                        void handleQuickLogDay(selectedDay, {
                          quantity: parsed,
                          action:
                            parsed === 0
                              ? 'skipped'
                              : activeVendor.category === 'laundry'
                              ? 'given'
                              : 'received',
                          replaceExistingVisits: true,
                        });
                      }
                    }}
                    className="flex items-center gap-1.5 ml-auto"
                  >
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      value={customQty}
                      onChange={(e) => setCustomQty(e.target.value)}
                      placeholder={`Qty (${unitTag})`}
                      className="w-20 px-2.5 py-2 text-xs font-bold bg-slate-800 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={isUpdating}
                      className="px-3 py-2 bg-white text-slate-900 hover:bg-slate-100 rounded-xl text-xs font-extrabold flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Set</span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2.5">
            <Link
              href={`/household/settle?vendorId=${activeVendor.id}&month=${activeMonth}`}
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Receipt className="w-3.5 h-3.5 text-blue-600" />
              <span>Pay &amp; UPI QR ({monthLabel.split(' ')[0]})</span>
            </Link>

            <a
              href={generateWhatsAppVisitSlip()}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs px-5 py-2.5 rounded-xl flex items-center justify-center gap-2 shadow-xs transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Share {monthLabel.split(' ')[0]} Visits on WhatsApp</span>
              <ExternalLink className="w-3 h-3 opacity-75" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
