'use client';

import React, { useState, useEffect } from 'react';
import MicButton from '@/components/MicButton';
import CustomerCalendarModal from '@/components/CustomerCalendarModal';
import {
  Sparkles,
  Building2,
  IndianRupee,
  Send,
  Plus,
  CheckCircle2,
  X,
  Calendar
} from 'lucide-react';
import { playSuccessChime } from '@/lib/chime';
import confetti from 'canvas-confetti';
import { formatDayLabel, shiftISODate, todayISO } from '@/lib/dates';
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

interface VendorDashboardProps {
  businessName: string;
  vendorCategory: string;
  routeName: string;
  merchantUpiPhone?: string;
  merchantRate?: number;
  customers: Customer[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  isProcessing: boolean;
  vendorBatchNotice: any[] | null;
  addedCustomerNotice?: any | null;
  queryAnswer?: { title: string; summary: string } | null;
  addFlatSignal?: number;
  onTranscript: (text: string) => void;
  onRefreshCustomers: () => Promise<void> | void;
  onOpenOnboarding: () => void;
}

export default function VendorDashboard({
  businessName,
  vendorCategory,
  routeName,
  merchantUpiPhone = '9876543210',
  merchantRate = 68,
  customers,
  selectedDate,
  onSelectDate,
  isProcessing,
  vendorBatchNotice,
  addedCustomerNotice,
  queryAnswer,
  addFlatSignal = 0,
  onTranscript,
  onRefreshCustomers,
  onOpenOnboarding,
}: VendorDashboardProps) {
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [selectedCalendarCustomerId, setSelectedCalendarCustomerId] = useState<string | null>(null);
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);

  const [newFlat, setNewFlat] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newQty, setNewQty] = useState('1.5');
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    if (addFlatSignal > 0) {
      setShowAddCustomerModal(true);
    }
  }, [addFlatSignal]);

  const trade = tradeMeta(vendorCategory);
  const today = todayISO();

  const dateStrip = [0, -1, -2, -3, -4].map((offset) => {
    const iso = shiftISODate(today, offset);
    return {
      date: iso,
      label: offset === 0 ? `Aaj (${formatDayLabel(iso)})` : formatDayLabel(iso),
    };
  });

  const vendorPresets = [
    { label: '➕ Add 405 Nandaniya Ji', text: 'Add 405 flat number Nandaniya ji' },
    { label: '➕ 405 नंदानिया जी (Hindi)', text: 'फ्लैट 405 नंदानिया जी को जोड़ो' },
    { label: `${trade.icon} Gupta Ji 2 Extra`, text: `Gupta ji ko 2 ${trade.spokenUnit} extra diya aaj` },
    {
      label: '🛵 Route Run (402, 501, 104)',
      text: vendorCategory === 'water'
        ? 'Flat 402 do can, Flat 501 ek can, Flat 104 chhutti'
        : vendorCategory === 'tiffin'
        ? 'Flat 402 do tiffin, Flat 501 ek tiffin, Flat 104 chhutti'
        : 'Flat 402 dedh litre, Flat 501 do litre, Flat 104 chhutti'
    },
    { label: '❓ Flat 402 Balance', text: 'Flat 402 ka kitna pending balance hai?' },
    { label: '💰 Total Vasooli', text: 'Total vasooli kitni baaki hai?' },
    { label: '↩️ Undo Last Delivery', text: 'Arrey galat ho gaya, cancel karo' },
  ];

  // Aggregate all deliveries on `selectedDate` per customer (no hidden duplicate rows)
  const getDayAggregate = (c: Customer) => {
    const rows = (c.deliveries || []).filter((d) => d.deliveryDate === selectedDate);
    if (rows.length === 0) return null;
    const totalQty = rows.reduce((sum, r) => sum + (r.action === 'absent' ? 0 : r.quantity), 0);
    const isAbsent = totalQty === 0 && rows.some((r) => r.action === 'absent');
    const isExtra =
      !isAbsent &&
      (rows.some((r) => r.action === 'extra') || (c.dailyQuantity > 0 && totalQty > c.dailyQuantity));
    return { totalQty, isAbsent, isExtra, count: rows.length };
  };

  // Real KPI stats computed strictly from DB deliveries on `selectedDate`
  let deliveredFlatsCount = 0;
  let absentFlatsCount = 0;
  for (const c of customers) {
    const agg = getDayAggregate(c);
    if (!agg) continue;
    if (agg.isAbsent) absentFlatsCount += 1;
    else if (agg.totalQty > 0) deliveredFlatsCount += 1;
  }
  const totalReceivables = customers.reduce((sum, c) => sum + (c.pendingBalance || 0), 0);

  // Derive live customer object for calendar modal so updates reflect immediately
  const selectedCalendarCustomer = selectedCalendarCustomerId
    ? customers.find((c) => c.id === selectedCalendarCustomerId) || null
    : null;

  // Direct API quick-log scoped to the exact customer.id & selectedDate (never goes through voice parser)
  const handleQuickLog = async (customer: Customer, qty: number, isAbsent: boolean = false) => {
    setQuickBusyId(customer.id);
    try {
      const res = await fetch('/api/vendor/customers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: customer.id,
          deliveryDate: selectedDate,
          quantity: isAbsent ? 0 : qty,
          action: isAbsent ? 'absent' : 'received',
          mode: isAbsent ? 'set' : 'add'
        })
      });
      if (res.ok) {
        playSuccessChime();
        confetti({ particleCount: 25, spread: 55, origin: { y: 0.8 } });
        await onRefreshCustomers();
      }
    } catch (e) {
      console.error(e);
    } finally {
      setQuickBusyId(null);
    }
  };

  const handleUpdateDeliveryFromCalendar = async (
    customerId: string,
    date: string,
    quantity: number,
    action: string
  ) => {
    try {
      await fetch('/api/vendor/customers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          deliveryDate: date,
          quantity,
          action,
          mode: 'set'
        })
      });
      await onRefreshCustomers();
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFlat.trim()) return;
    setAddError(null);

    try {
      const res = await fetch('/api/vendor/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          flatNumber: newFlat.trim().toLowerCase().startsWith('flat') ? newFlat.trim() : `Flat ${newFlat.trim()}`,
          customerName: newName.trim() || 'Resident',
          phone: newPhone.trim() || undefined,
          dailyQuantity: parseFloat(newQty) || 0,
          pendingBalance: 0
        })
      });

      const data = await res.json();
      if (!res.ok) {
        setAddError(data.error || 'Could not add flat.');
        return;
      }

      playSuccessChime();
      setShowAddCustomerModal(false);
      setNewFlat('');
      setNewName('');
      setNewPhone('');
      setAddError(null);
      await onRefreshCustomers();
    } catch (err) {
      console.error(err);
      setAddError('Network error while adding flat.');
    }
  };

  const getWhatsAppInvoiceLink = (c: Customer) => {
    const cleanUpi = merchantUpiPhone ? merchantUpiPhone.replace(/[^0-9]/g, '') : '';
    const upiLine =
      cleanUpi && c.pendingBalance > 0
        ? `\n\n📲 *Pay via UPI:* upi://pay?pa=${cleanUpi}@upi&pn=${encodeURIComponent(businessName)}&am=${c.pendingBalance.toFixed(0)}`
        : '';
    const dailyLine =
      c.dailyQuantity > 0
        ? `${trade.icon} Daily Supply: ${formatQty(c.dailyQuantity)} ${trade.short}/day (Rate: ₹${merchantRate}/${trade.label})\n`
        : `${trade.icon} Rate: ₹${merchantRate}/${trade.label}\n`;

    const text = `🙏 *Namaste ${c.customerName}*,\n\n*${businessName} - Bill Summary* 📋\nDelivery Route: ${routeName}\n${c.flatNumber}\n-----------------------------------\n${dailyLine}💰 *Total Pending Balance:* ₹${c.pendingBalance.toFixed(0)}${upiLine}\n\n_Generated via RozHisaab Vyapari Console_`;
    const cleanPhone = c.phone ? c.phone.replace(/[^0-9]/g, '') : '';
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-6">

      {/* Top Merchant Commercial Header */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 shadow-xl border border-slate-800 relative overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-2xl text-emerald-400">
              {trade.icon}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">{businessName}</h1>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                  Vyapari Console
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 font-medium flex items-center gap-1.5 mt-0.5">
                <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Route: <strong>{routeName}</strong> • ₹{merchantRate}/{trade.label}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onOpenOnboarding}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold px-3 py-2 rounded-xl border border-slate-700 transition-all flex items-center gap-1.5"
            >
              <span>⚙️ Route Setup</span>
            </button>
            <button
              onClick={() => {
                setAddError(null);
                setShowAddCustomerModal(true);
              }}
              className="bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-black px-3.5 py-2 rounded-xl shadow-md shadow-emerald-600/30 transition-all flex items-center gap-1"
            >
              <Plus className="w-4 h-4" />
              <span>Add Flat</span>
            </button>
          </div>
        </div>

        {/* Top 4 Live KPI Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-800">
          <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Total Route Flats</span>
            <span className="text-xl font-black text-white mt-0.5 block">{customers.length} Flats</span>
          </div>

          <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
              Deliveries ({formatDayLabel(selectedDate)})
            </span>
            <span className="text-xl font-black text-emerald-400 mt-0.5 block">
              {deliveredFlatsCount} / {customers.length} Done
            </span>
          </div>

          <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Flats on Leave</span>
            <span className="text-xl font-black text-amber-400 mt-0.5 block">
              {absentFlatsCount} Chhutti
            </span>
          </div>

          <div className="bg-slate-800/60 rounded-2xl p-3 border border-slate-700/50">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">Total Vasooli Due</span>
            <span className="text-xl font-black text-emerald-400 mt-0.5 flex items-center">
              <IndianRupee className="w-4 h-4" />
              {totalReceivables.toFixed(0)}
            </span>
          </div>
        </div>
      </div>

      {/* 2-Column Responsive Route Workspace */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">

        {/* ================= LEFT COLUMN: VENDOR VOICE ROUTE STATION ================= */}
        <div className="md:col-span-5 space-y-4 md:sticky md:top-24">
          <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="text-xl">🎙️</span>
                <div>
                  <h2 className="text-sm font-black text-slate-900 tracking-tight">Route Voice Station</h2>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Logging for <strong>{formatDayLabel(selectedDate)}</strong>
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Voice Ready
              </span>
            </div>

            {/* Mic Button */}
            <MicButton
              onTranscriptComplete={onTranscript}
              isProcessing={isProcessing}
              variant="vendor"
            />

            {/* Vendor Voice Presets */}
            <div className="pt-2 border-t border-slate-100">
              <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-2 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-emerald-600" />
                Tap-to-Test Voice Presets (Hindi & Hinglish):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {vendorPresets.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => onTranscript(p.text)}
                    disabled={isProcessing}
                    className="text-[11px] bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-800 px-2.5 py-1.5 rounded-xl shadow-2xs active:scale-95 transition-all text-left flex items-center gap-1 font-semibold"
                  >
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Vendor Voice Q&A Answer Card */}
          {queryAnswer && (
            <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-3xl p-5 shadow-xs animate-fade-in">
              <div className="flex items-center gap-2 text-amber-900 font-black text-xs mb-1">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>{queryAnswer.title}</span>
              </div>
              <p className="text-xs text-amber-950 font-medium">{queryAnswer.summary}</p>
            </div>
          )}

          {/* Spoken Batch Route Delivery Notice */}
          {vendorBatchNotice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-4 shadow-xs animate-fade-in">
              <div className="flex items-center gap-1.5 text-emerald-900 font-black text-xs mb-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Delivery & Balance Updated Live!</span>
              </div>
              <div className="space-y-1">
                {vendorBatchNotice.map((d, i) => (
                  <div key={i} className="text-xs text-emerald-800 flex items-center justify-between">
                    <span className="font-bold">{d.customerName || d.flatNumber}:</span>
                    <span>
                      {d.action === 'absent'
                        ? '🏖️ Chhutti'
                        : `${trade.icon} ${formatQty(d.quantity)} ${trade.short} ${d.isExtra ? '(Extra)' : ''} Delivered`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* New Customer / Flat Added Celebration Notice */}
          {addedCustomerNotice && (
            <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-300 rounded-3xl p-4 shadow-xs animate-fade-in">
              <div className="flex items-center gap-2 text-emerald-950 font-black text-xs mb-1">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Naya Flat Delivery Route Mein Jud Gaya!</span>
              </div>
              <div className="text-xs text-emerald-900 font-semibold mt-1">
                <span className="font-black text-emerald-950 px-2 py-0.5 bg-emerald-100 rounded-md font-mono mr-1.5">
                  {addedCustomerNotice.flatNumber}
                </span>
                <span>{addedCustomerNotice.customerName}</span>
                {addedCustomerNotice.dailyQuantity > 0 ? (
                  <span className="text-slate-500 text-[11px] ml-1.5">
                    (Daily Supply: <strong>{formatQty(addedCustomerNotice.dailyQuantity)} {trade.short}</strong>)
                  </span>
                ) : (
                  <span className="text-slate-500 text-[11px] ml-1.5">
                    (No daily quantity forced • Balance ₹0)
                  </span>
                )}
              </div>
              <p className="text-[11px] text-emerald-700 font-medium mt-1.5">
                Aap jab delivery denge, tabhi hisaab aur balance update hoga.
              </p>
            </div>
          )}

          {/* Spoken Voice Syntax Guide */}
          <div className="bg-slate-900 text-slate-200 rounded-3xl p-4 text-xs border border-slate-800 shadow-xs">
            <h4 className="font-black text-white flex items-center gap-1.5 mb-2">
              <span>🛵 Voice Delivery Examples:</span>
            </h4>
            <div className="space-y-1.5 text-[11px] text-slate-300">
              <p className="bg-slate-800/80 p-2 rounded-xl font-mono text-[10px] text-emerald-400">
                "Gupta ji को 2 {trade.short} extra दिया आज"
              </p>
              <p className="bg-slate-800/80 p-2 rounded-xl font-mono text-[10px] text-emerald-400">
                "Flat 402 ka kitna pending balance hai?"
              </p>
              <ul className="pl-3 list-disc space-y-1 text-slate-400 text-[10px]">
                <li>Customer name ya Flat bolkar turant balance update hota hai</li>
                <li>Devanagari, Gujarati aur Hinglish sabhi support hote hain</li>
                <li>Har delivery tarikh-wise calendar card mein save hoti hai</li>
              </ul>
            </div>
          </div>
        </div>

        {/* ================= RIGHT COLUMN: APARTMENT ROUTE RUN SHEET & CALENDAR ================= */}
        <div className="md:col-span-7 space-y-4">

          {/* Dynamic IST Tarikh / Date Strip */}
          <div className="bg-white border border-slate-200/80 rounded-3xl p-4 shadow-xs flex items-center justify-between overflow-x-auto gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-slate-700 flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                <span>Tarikh:</span>
              </span>
              {dateStrip.map((d) => (
                <button
                  key={d.date}
                  onClick={() => onSelectDate(d.date)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-xl transition-all whitespace-nowrap ${
                    selectedDate === d.date
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Customer Cards Book */}
          <div className="bg-white border border-slate-200/80 rounded-3xl p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-black text-slate-900 tracking-tight">
                  {routeName} — Route Customer Book
                </h3>
                <p className="text-[11px] text-slate-400 font-medium">
                  Daily flat deliveries ({formatDayLabel(selectedDate)}) & monthly receivables
                </p>
              </div>

              <span className="text-xs font-black text-emerald-600">
                Total Vasooli: ₹{totalReceivables.toFixed(0)}
              </span>
            </div>

            {/* Flat Customer Cards */}
            <div className="space-y-3 mt-2">
              {customers.map((c) => {
                const agg = getDayAggregate(c);
                const busy = quickBusyId === c.id;

                return (
                  <div
                    key={c.id}
                    className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/50 hover:bg-slate-50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-black bg-slate-900 text-white px-2 py-0.5 rounded-lg font-mono">
                          {c.flatNumber}
                        </span>
                        <span className="text-xs font-bold text-slate-900">{c.customerName}</span>

                        {agg && (
                          <span className={`text-[9px] font-black px-2 py-0.5 rounded-md ${
                            agg.isAbsent
                              ? 'bg-amber-100 text-amber-800'
                              : agg.isExtra
                              ? 'bg-emerald-100 text-emerald-800 font-black'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}>
                            {agg.isAbsent
                              ? '🏖️ Chhutti'
                              : `${trade.icon} ${formatQty(agg.totalQty)} ${trade.short}${agg.isExtra ? ' (Extra)' : ''}`}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-500 font-medium flex-wrap">
                        <span>
                          Daily: <strong>{c.dailyQuantity > 0 ? `${formatQty(c.dailyQuantity)} ${trade.short}` : 'On demand'}</strong>
                        </span>
                        <span>•</span>
                        <span className="text-emerald-700 font-bold">
                          Balance: ₹{c.pendingBalance.toFixed(0)}
                        </span>
                        {c.phone && (
                          <>
                            <span>•</span>
                            <span className="text-slate-400 font-mono text-[10px]">{c.phone}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Quick 1-Tap Delivery & Calendar Buttons */}
                    <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap">
                      {trade.quickSteps.map((step) => (
                        <button
                          key={step}
                          disabled={busy}
                          onClick={() => handleQuickLog(c, step)}
                          className="text-[10px] font-bold px-2 py-1 bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 rounded-lg active:scale-95 transition-all disabled:opacity-50"
                        >
                          +{formatQty(step)}{trade.short === 'L' ? 'L' : ` ${trade.short}`}
                        </button>
                      ))}
                      <button
                        disabled={busy}
                        onClick={() => handleQuickLog(c, 0, true)}
                        className="text-[10px] font-bold px-2 py-1 bg-white hover:bg-amber-50 text-slate-500 hover:text-amber-700 border border-slate-200 rounded-lg active:scale-95 transition-all disabled:opacity-50"
                      >
                        Chhutti
                      </button>

                      {/* Monthly Calendar Card Button */}
                      <button
                        onClick={() => setSelectedCalendarCustomerId(c.id)}
                        className="text-[10px] font-bold px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg flex items-center gap-1 active:scale-95 transition-all"
                        title="View Monthly Delivery Calendar Card"
                      >
                        <Calendar className="w-3 h-3 text-blue-600" />
                        <span>{trade.cardLabel}</span>
                      </button>

                      {/* Send Bill Button */}
                      <a
                        href={getWhatsAppInvoiceLink(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center gap-1 shadow-2xs active:scale-95 transition-all"
                        title="Send WhatsApp Bill"
                      >
                        <Send className="w-2.5 h-2.5" />
                        <span>Bill</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

      </div>

      {/* Live Monthly Calendar Card Modal */}
      {selectedCalendarCustomer && (
        <CustomerCalendarModal
          customer={selectedCalendarCustomer}
          businessName={businessName}
          vendorCategory={vendorCategory}
          routeName={routeName}
          merchantUpiPhone={merchantUpiPhone}
          merchantRate={merchantRate}
          isOpen={Boolean(selectedCalendarCustomer)}
          onClose={() => setSelectedCalendarCustomerId(null)}
          onUpdateDelivery={handleUpdateDeliveryFromCalendar}
        />
      )}

      {/* Add Customer Flat Modal */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-slate-200 text-slate-900">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black text-slate-900">Add Flat to Delivery Route</h3>
              <button onClick={() => setShowAddCustomerModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            {addError && (
              <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {addError}
              </div>
            )}

            <form onSubmit={handleAddCustomer} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Flat Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Flat 602"
                  value={newFlat}
                  onChange={(e) => setNewFlat(e.target.value)}
                  className="w-full text-xs font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Resident / Customer Name</label>
                <input
                  type="text"
                  placeholder="e.g. Agarwal Ji"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full text-xs font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Phone Number (WhatsApp)</label>
                <input
                  type="tel"
                  placeholder="Optional 10-digit number"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  className="w-full text-xs font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Daily Quantity ({trade.unit})
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  value={newQty}
                  onChange={(e) => setNewQty(e.target.value)}
                  className="w-full text-xs font-bold text-slate-900 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <button
                type="submit"
                className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-md shadow-emerald-600/20 transition-all"
              >
                Add Flat to Route
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
