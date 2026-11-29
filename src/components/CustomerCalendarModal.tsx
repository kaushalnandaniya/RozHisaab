'use client';

import React, { useState } from 'react';
import {
  X,
  Calendar as CalendarIcon,
  IndianRupee,
  Send,
  ExternalLink,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { playSuccessChime } from '@/lib/chime';
import confetti from 'canvas-confetti';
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
  deliveryDate: string; // YYYY-MM-DD
  quantity: number;
  unit: string;
  action: string; // received, absent, extra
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
}: CustomerCalendarModalProps) {
  const [activeMonth, setActiveMonth] = useState<string>(() => monthOf());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  if (!isOpen) return null;

  const trade = tradeMeta(vendorCategory);
  const todayStr = todayISO();
  const totalDays = daysInMonth(activeMonth);
  const leadingEmptySlots = firstWeekdayMondayBased(activeMonth);
  const monthLabel = formatMonthLabel(activeMonth);

  // Aggregate ALL logged deliveries per day strictly inside `activeMonth`
  // (so multiple logs on the same date combine cleanly and past unlogged days are never fabricated)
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

  // Monthly stats computed purely from actual logged deliveries in `activeMonth`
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
    setSelectedDay(selectedDay === day ? null : day);
  };

  const handleQuickSet = async (day: number, qty: number, action: string) => {
    setIsUpdating(true);
    try {
      const dayStr = String(day).padStart(2, '0');
      const dateStr = `${activeMonth}-${dayStr}`;
      await onUpdateDelivery(customer.id, dateStr, qty, action);
      playSuccessChime();
      confetti({ particleCount: 25, spread: 50, origin: { y: 0.7 } });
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
    lines.push(`\n_Hisaab generated hands-free via RozHisaab_`);

    const cleanPhone = customer.phone ? customer.phone.replace(/[^0-9]/g, '') : '';
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in">
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto">

        {/* Header Bar */}
        <div className="bg-slate-900 text-white p-5 sm:p-6 border-b border-slate-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-3xl p-2 bg-emerald-500/20 text-emerald-400 rounded-2xl border border-emerald-500/30">
                {trade.icon}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black bg-emerald-500/20 text-emerald-400 px-2.5 py-0.5 rounded-lg font-mono">
                    {customer.flatNumber}
                  </span>
                  <h2 className="text-lg sm:text-xl font-black text-white">{customer.customerName}</h2>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 font-medium">
                  {trade.slipTitle} • {monthLabel}
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition-all"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Monthly KPI Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-slate-800 text-xs">
            <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/50">
              <span className="text-[10px] text-slate-400 font-bold block">Regular Daily</span>
              <span className="text-sm font-black text-white">
                {customer.dailyQuantity > 0 ? `${formatQty(customer.dailyQuantity)} ${trade.short}/day` : 'On demand'}
              </span>
            </div>

            <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/50">
              <span className="text-[10px] text-slate-400 font-bold block">Logged ({monthLabel.split(' ')[0]})</span>
              <span className="text-sm font-black text-emerald-400">
                {formatQty(totalDelivered)} {trade.short} ({totalDaysPresent}d)
              </span>
            </div>

            <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/50">
              <span className="text-[10px] text-slate-400 font-bold block">Leaves (Chhutti)</span>
              <span className="text-sm font-black text-amber-400">{totalDaysAbsent} Days</span>
            </div>

            <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/50">
              <span className="text-[10px] text-slate-400 font-bold block">Pending Balance</span>
              <span className="text-sm font-black text-emerald-400 flex items-center">
                <IndianRupee className="w-3.5 h-3.5" />
                {customer.pendingBalance.toFixed(0)}
              </span>
            </div>
          </div>
        </div>

        {/* Monthly Calendar Grid */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedDay(null);
                  setActiveMonth((m) => shiftMonth(m, -1));
                }}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <CalendarIcon className="w-4 h-4 text-emerald-600" />
                <span>{monthLabel}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedDay(null);
                  setActiveMonth((m) => shiftMonth(m, 1));
                }}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <span className="text-[11px] text-slate-400 font-medium">
              Tap any date to log or adjust • Month total: ₹{monthBilledAmount.toFixed(0)}
            </span>
          </div>

          {/* Days Grid (7 columns: Mon to Sun) */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dayName, idx) => (
              <div key={idx} className="text-center text-[10px] font-black text-slate-400 uppercase py-1">
                {dayName}
              </div>
            ))}

            {Array.from({ length: leadingEmptySlots }).map((_, i) => (
              <div key={`empty-${i}`} className="p-2 rounded-xl bg-slate-50/30 border border-transparent opacity-30" />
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
                  qtyDisplay = 'Chhutti';
                } else if (delivery.isExtra) {
                  isExtra = true;
                  qtyDisplay = `${formatQty(delivery.quantity)} ${trade.short} ⭐`;
                } else {
                  qtyDisplay = `${formatQty(delivery.quantity)} ${trade.short}`;
                }
              }

              return (
                <div key={day} className="relative">
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleDayClick(day)}
                    className={`w-full p-2 rounded-2xl border text-center transition-all flex flex-col items-center justify-between min-h-[60px] sm:min-h-[68px] ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500 shadow-md'
                        : isToday
                        ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/40 shadow-xs'
                        : isAbsent
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : isExtra
                        ? 'border-emerald-300 bg-emerald-100/70 text-emerald-950 font-black'
                        : delivery
                        ? 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-800'
                        : isFuture
                        ? 'border-slate-100 bg-slate-50/50 text-slate-400'
                        : 'border-dashed border-slate-200 bg-slate-50/40 hover:bg-slate-100 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full px-0.5">
                      <span className={`text-[10px] font-mono font-bold ${
                        isToday ? 'text-emerald-700 font-black' : 'text-slate-400'
                      }`}>
                        {day}
                      </span>
                      {isToday && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Aaj" />
                      )}
                    </div>

                    <span className={`text-[11px] font-extrabold block my-auto ${
                      isAbsent
                        ? 'text-amber-700'
                        : isExtra
                        ? 'text-emerald-800 font-black'
                        : delivery
                        ? 'text-slate-900'
                        : 'text-slate-300'
                    }`}>
                      {qtyDisplay}
                    </span>
                  </button>

                  {/* Inline Day Edit Popover */}
                  {isSelected && (
                    <div className="absolute z-20 left-1/2 -translate-x-1/2 -top-14 bg-slate-900 text-white rounded-xl p-1.5 shadow-2xl flex items-center gap-1 border border-slate-700 animate-fade-in whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleQuickSet(day, baseQty, 'received')}
                        className="px-2 py-1 text-[10px] font-bold bg-slate-800 hover:bg-slate-700 rounded-lg"
                      >
                        {formatQty(baseQty)} {trade.short}
                      </button>
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleQuickSet(day, baseQty + stepOne, 'extra')}
                        className="px-2 py-1 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-500 rounded-lg"
                      >
                        +{formatQty(stepOne)} Extra
                      </button>
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleQuickSet(day, baseQty + stepTwo, 'extra')}
                        className="px-2 py-1 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-500 rounded-lg"
                      >
                        +{formatQty(stepTwo)} Extra
                      </button>
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => handleQuickSet(day, 0, 'absent')}
                        className="px-2 py-1 text-[10px] font-bold bg-amber-600 hover:bg-amber-500 rounded-lg"
                      >
                        Chhutti
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Action Footer */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-slate-500 font-medium">
              💡 Rate: ₹{merchantRate} / {trade.label} • Har date par auto-calculated
            </span>

            <a
              href={generateMonthlyWhatsAppCard()}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs px-5 py-3 rounded-2xl flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all"
            >
              <Send className="w-3.5 h-3.5" />
              <span>WhatsApp Par {monthLabel.split(' ')[0]} Card Bhejein</span>
              <ExternalLink className="w-3 h-3 opacity-70" />
            </a>
          </div>

        </div>

      </div>
    </div>
  );
}
