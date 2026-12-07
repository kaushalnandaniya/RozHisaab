'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Calendar as CalendarIcon,
  IndianRupee,
  Send,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Check,
  Trash2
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
import { formatQty, tradeMeta } from '@/lib/persona';

interface CustomerDelivery {
  id: string;
  customerId: string;
  deliveryDate: string;
  quantity: number;
  unit: string;
  action: string;
  amount: number;
  notes?: string;
}

interface Customer {
  id: string;
  flatNumber: string;
  customerName: string;
  phone?: string;
  dailyQuantity: number;
  pendingBalance: number;
  deliveries?: CustomerDelivery[];
}

interface DaySummary {
  quantity: number;
  amount: number;
  isAbsent: boolean;
  isExtra: boolean;
  count: number;
}

interface CustomerCalendarModalProps {
  customer: Customer;
  businessName: string;
  vendorCategory?: string;
  routeName: string;
  merchantUpiPhone?: string;
  merchantRate?: number;
  isOpen: boolean;
  onClose: () => void;
  onUpdateDelivery: (customerId: string, date: string, quantity: number, action: string) => Promise<void>;
  onClearDelivery?: (customerId: string, date: string) => Promise<void>;
}

export default function CustomerCalendarModal({
  customer,
  businessName,
  vendorCategory = 'milk',
  routeName,
  merchantUpiPhone = '9876543210',
  merchantRate = 68,
  isOpen,
  onClose,
  onUpdateDelivery,
  onClearDelivery,
}: CustomerCalendarModalProps) {
  const [activeMonth, setActiveMonth] = useState<string>(() => monthOf());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [customQty, setCustomQty] = useState<string>('');
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trade = tradeMeta(vendorCategory);
  const todayStr = todayISO();
  const totalDays = daysInMonth(activeMonth);
  const leadingEmptySlots = firstWeekdayMondayBased(activeMonth);
  const monthLabel = formatMonthLabel(activeMonth);

  const dayMap: Record<number, DaySummary> = {};
  if (customer.deliveries) {
    const prefix = `${activeMonth}-`;
    for (const d of customer.deliveries) {
      if (!d.deliveryDate.startsWith(prefix)) continue;
      const dayNum = parseInt(d.deliveryDate.slice(8, 10), 10);
      if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > totalDays) continue;

      const existing = dayMap[dayNum];
      if (!existing) {
        dayMap[dayNum] = {
          quantity: d.action === 'absent' ? 0 : d.quantity,
          amount: d.amount,
          isAbsent: d.action === 'absent',
          isExtra: d.action === 'extra' || (customer.dailyQuantity > 0 && d.quantity > customer.dailyQuantity),
          count: 1,
        };
      } else {
        if (d.action === 'absent') {
          existing.isAbsent = existing.quantity === 0;
        } else {
          existing.quantity += d.quantity;
          existing.amount += d.amount;
          existing.isAbsent = false;
          if (d.action === 'extra' || (customer.dailyQuantity > 0 && existing.quantity > customer.dailyQuantity)) {
            existing.isExtra = true;
          }
        }
        existing.count += 1;
      }
    }
  }

  let totalDelivered = 0;
  let totalDaysPresent = 0;
  let totalDaysAbsent = 0;
  let monthBilledAmount = 0;

  for (let d = 1; d <= totalDays; d++) {
    const entry = dayMap[d];
    if (!entry) continue;
    if (entry.isAbsent) {
      totalDaysAbsent += 1;
    } else if (entry.quantity > 0) {
      totalDelivered += entry.quantity;
      totalDaysPresent += 1;
      monthBilledAmount += entry.amount;
    }
  }

  const baseQty = customer.dailyQuantity > 0 ? customer.dailyQuantity : trade.quickSteps[0];
  const stepOne = trade.quickSteps[0];
  const stepTwo = trade.quickSteps[Math.min(2, trade.quickSteps.length - 1)];

  const handleDayClick = (day: number) => {
    if (selectedDay === day) {
      setSelectedDay(null);
      return;
    }
    setSelectedDay(day);
    const existing = dayMap[day];
    setCustomQty(existing && !existing.isAbsent ? String(existing.quantity) : String(baseQty));
  };

  const handleQuickSet = async (day: number, qty: number, action: string) => {
    setIsUpdating(true);
    try {
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${activeMonth}-${dayStr}`;
      await onUpdateDelivery(customer.id, dateStr, qty, action);
      playSuccessChime();
      setSelectedDay(null);
    } catch (e) {
      console.error(e);
    } finally {
      setIsUpdating(false);
    }
  };

  const handleClearDay = async (day: number) => {
    if (!onClearDelivery) return;
    setIsUpdating(true);
    try {
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${activeMonth}-${dayStr}`;
      await onClearDelivery(customer.id, dateStr);
      playUndoChime();
      setSelectedDay(null);
    } catch (e) {
      console.error(e);
    } finally {
      setIsUpdating(false);
    }
  };

  const generateMonthlyWhatsAppCard = () => {
    const lines: string[] = [];
    lines.push(`🙏 *Namaste ${customer.customerName}*,`);
    lines.push(`*${businessName} - ${monthLabel} Delivery Slip* 📋`);
    lines.push(`${customer.flatNumber} • ${routeName}`);
    lines.push(`-----------------------------------`);
    lines.push(`📅 *Date-wise Logged Deliveries:*`);

    let loggedRows = 0;
    for (let d = 1; d <= totalDays; d++) {
      const entry = dayMap[d];
      if (!entry) continue;
      loggedRows += 1;
      const dayStr = String(d).padStart(2, '0');
      const shortMonth = monthLabel.split(' ')[0].slice(0, 3);
      if (entry.isAbsent) {
        lines.push(`${dayStr} ${shortMonth}: 🏖️ Chhutti / Absent`);
      } else if (entry.isExtra) {
        lines.push(`${dayStr} ${shortMonth}: ${trade.icon} *${formatQty(entry.quantity)} ${trade.short} (Extra)*`);
      } else {
        lines.push(`${dayStr} ${shortMonth}: ${trade.icon} ${formatQty(entry.quantity)} ${trade.short}`);
      }
    }

    if (loggedRows === 0) {
      lines.push(`No deliveries logged yet for ${monthLabel}.`);
    }

    lines.push(`-----------------------------------`);
    lines.push(`${trade.icon} *Total Delivered (${monthLabel}):* ${formatQty(totalDelivered)} ${trade.short} (${totalDaysPresent} days)`);
    if (totalDaysAbsent > 0) {
      lines.push(`🏖️ *Leaves (Chhutti):* ${totalDaysAbsent} days`);
    }
    lines.push(`💵 *Rate:* ₹${merchantRate}/${trade.label}`);
    lines.push(`💰 *Total Pending Balance:* ₹${customer.pendingBalance.toFixed(0)}`);
    if (customer.pendingBalance > 0 && merchantUpiPhone) {
      const cleanUpi = merchantUpiPhone.replace(/[^0-9]/g, '');
      if (cleanUpi) {
        lines.push(`\n📲 *Pay via UPI:* upi://pay?pa=${cleanUpi}@upi&pn=${encodeURIComponent(businessName)}&am=${customer.pendingBalance.toFixed(0)}`);
      }
    }
    lines.push(`\n_Generated via RozHisaab_`);

    const cleanPhone = customer.phone ? customer.phone.replace(/[^0-9]/g, '') : '';
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isUpdating) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto animate-modal-pop">
        {/* Refined Header */}
        <div className="p-5 sm:p-6 border-b border-slate-100 bg-gradient-to-br from-emerald-50/70 via-white to-slate-50">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
                {trade.icon}
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black bg-slate-900 text-white px-2.5 py-0.5 rounded-lg font-mono">
                    {customer.flatNumber}
                  </span>
                  <h2 className="text-lg font-extrabold text-slate-900">{customer.customerName}</h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {trade.slipTitle} • {routeName}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors"
              aria-label="Close calendar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 4 Clear Monthly Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 text-xs">
            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">Regular Daily</span>
              <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                {customer.dailyQuantity > 0 ? `${formatQty(customer.dailyQuantity)} ${trade.short}` : 'On demand'}
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">{monthLabel.split(' ')[0]} Logged</span>
              <span className="text-sm font-extrabold text-emerald-700 tabular-nums">
                {formatQty(totalDelivered)} {trade.short} ({totalDaysPresent}d)
              </span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">Leaves</span>
              <span className="text-sm font-extrabold text-amber-600 tabular-nums">{totalDaysAbsent} days</span>
            </div>

            <div className="bg-white p-2.5 rounded-xl border border-slate-200/80">
              <span className="text-[11px] text-slate-500 block">Pending Due</span>
              <span className="text-sm font-extrabold text-emerald-700 tabular-nums flex items-center">
                <IndianRupee className="w-3.5 h-3.5" />
                {customer.pendingBalance.toFixed(0)}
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
                <CalendarIcon className="w-3.5 h-3.5 text-emerald-600" />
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
            <span className="text-xs text-slate-500 font-medium tabular-nums">
              Tap any date to edit • Month bill: <strong className="text-slate-900">₹{monthBilledAmount.toFixed(0)}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-white border border-slate-300" />
              Regular
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-200 border border-emerald-400" />
              Extra
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-300" />
              Leave (Chhutti)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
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
              const delivery = dayMap[day];
              const isToday = dateIso === todayStr;
              const isFuture = dateIso > todayStr;
              const isSelected = selectedDay === day;

              let qtyDisplay = '—';
              let isAbsent = false;
              let isExtra = false;

              if (delivery) {
                if (delivery.isAbsent) {
                  isAbsent = true;
                  qtyDisplay = 'Leave';
                } else if (delivery.isExtra) {
                  isExtra = true;
                  qtyDisplay = `${formatQty(delivery.quantity)} ${trade.short}*`;
                } else {
                  qtyDisplay = `${formatQty(delivery.quantity)} ${trade.short}`;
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
                      ? 'border-emerald-500 bg-emerald-50/70'
                      : isAbsent
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : isExtra
                      ? 'border-emerald-300 bg-emerald-100/70 text-emerald-950'
                      : delivery
                      ? 'border-slate-200 bg-white hover:border-slate-300 text-slate-800'
                      : isFuture
                      ? 'border-slate-100 bg-slate-50/50 text-slate-400'
                      : 'border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-100 text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className={`text-[10px] font-mono font-bold ${isToday ? 'text-emerald-700' : 'text-slate-400'}`}>
                      {day}
                    </span>
                    {isToday && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                  </div>

                  <span
                    className={`text-[11px] font-bold tabular-nums my-auto ${
                      isAbsent
                        ? 'text-amber-700'
                        : isExtra
                        ? 'text-emerald-800 font-extrabold'
                        : delivery
                        ? 'text-slate-900'
                        : 'text-slate-300'
                    }`}
                  >
                    {qtyDisplay}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Anchored Zero-Clipping Selected Day Editor Bar */}
          {selectedDay !== null && (
            <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-3 animate-fade-in">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold">
                  Edit {String(selectedDay).padStart(2, '0')} {monthLabel}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleQuickSet(selectedDay, baseQty, 'received')}
                  className="px-3 py-2 text-xs font-bold bg-slate-800 hover:bg-slate-700 rounded-xl transition-colors"
                >
                  Regular ({formatQty(baseQty)} {trade.short})
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleQuickSet(selectedDay, baseQty + stepOne, 'extra')}
                  className="px-3 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-colors"
                >
                  +{formatQty(stepOne)} Extra
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleQuickSet(selectedDay, baseQty + stepTwo, 'extra')}
                  className="px-3 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-colors"
                >
                  +{formatQty(stepTwo)} Extra
                </button>
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={() => handleQuickSet(selectedDay, 0, 'absent')}
                  className="px-3 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-500 rounded-xl transition-colors"
                >
                  Chhutti (Leave)
                </button>
                {onClearDelivery && dayMap[selectedDay] && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleClearDay(selectedDay)}
                    className="px-3 py-2 text-xs font-bold bg-rose-600/80 hover:bg-rose-600 rounded-xl flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = parseFloat(customQty);
                    if (Number.isFinite(parsed) && parsed >= 0) {
                      void handleQuickSet(
                        selectedDay,
                        parsed,
                        parsed === 0 ? 'absent' : parsed > baseQty ? 'extra' : 'received'
                      );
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
                    placeholder={`Qty (${trade.short})`}
                    className="w-20 px-2.5 py-2 text-xs font-bold bg-slate-800 border border-slate-700 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
              </div>
            </div>
          )}

          {/* Action Footer */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Rate: ₹{merchantRate}/{trade.label} • Auto-calculated per day
            </span>

            <a
              href={generateMonthlyWhatsAppCard()}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs px-5 py-3 rounded-xl flex items-center justify-center gap-2 shadow-xs transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Share {monthLabel.split(' ')[0]} Slip on WhatsApp</span>
              <ExternalLink className="w-3 h-3 opacity-75" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
