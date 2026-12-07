'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useVendor } from '@/components/vendor/VendorContext';
import {
  Send,
  Copy,
  Check,
  MessageSquare,
  IndianRupee,
  ExternalLink,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Wallet,
  Search
} from 'lucide-react';
import { playSuccessChime, playUndoChime } from '@/lib/chime';
import { formatMonthLabel, monthOf, shiftMonth } from '@/lib/dates';
import { formatQty } from '@/lib/persona';
import UpiQrCard from '@/components/UpiQrCard';
import ConfirmDialog from '@/components/ConfirmDialog';
import UndoToast from '@/components/UndoToast';

interface CustomerDelivery {
  id: string;
  deliveryDate: string;
  quantity: number;
  unit: string;
  action: string;
  amount: number;
}

interface CustomerPayment {
  id: string;
  amount: number;
  method: string;
  note?: string;
  paidAt: string;
}

interface Customer {
  id: string;
  flatNumber: string;
  customerName: string;
  phone?: string;
  dailyQuantity: number;
  totalBilled: number;
  totalPaid: number;
  pendingBalance: number;
  deliveries?: CustomerDelivery[];
  payments?: CustomerPayment[];
}

export default function VendorInvoicesPage() {
  const { business, activeRoute, trade } = useVendor();
  const [activeMonth, setActiveMonth] = useState<string>(() => monthOf());
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Partial / Full payment form (Event-Sourced CustomerPayment)
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'upi' | 'cash' | 'bank'>('upi');
  const [payNote, setPayNote] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const [loadingCustomers, setLoadingCustomers] = useState(true);
  const [paymentToDelete, setPaymentToDelete] = useState<CustomerPayment | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [billFilter, setBillFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [bulkCopied, setBulkCopied] = useState(false);

  const monthLabel = formatMonthLabel(activeMonth);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qCust = params.get('customerId');
    if (qCust) setSelectedCustomerId(qCust);
  }, []);

  const fetchCustomers = useCallback(async () => {
    setLoadingCustomers(true);
    try {
      const qs = activeRoute.id ? `?routeId=${encodeURIComponent(activeRoute.id)}` : '';
      const res = await fetch(`/api/vendor/customers${qs}`, { cache: 'no-store' });
      const data = await res.json();
      if (data.customers && data.customers.length > 0) {
        setCustomers(data.customers);
        setSelectedCustomerId((prev) =>
          prev && data.customers.some((c: Customer) => c.id === prev) ? prev : data.customers[0].id
        );
      } else {
        setCustomers([]);
        setSelectedCustomerId(null);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingCustomers(false);
    }
  }, [activeRoute.id]);

  useEffect(() => {
    fetchCustomers();
  }, [activeRoute.id, fetchCustomers]);

  const currentCustomer = customers.find((c) => c.id === selectedCustomerId) || customers[0];

  useEffect(() => {
    if (currentCustomer && currentCustomer.pendingBalance > 0) {
      setPayAmount(String(Math.round(currentCustomer.pendingBalance)));
    } else {
      setPayAmount('');
    }
  }, [currentCustomer?.id, currentCustomer?.pendingBalance]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    playSuccessChime();
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleMarkFullyPaid = async (customerId: string) => {
    if (savingPayment) return;
    setSavingPayment(true);
    try {
      const res = await fetch('/api/vendor/customers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customerId, clearBalance: true, paymentMethod: payMethod }),
      });
      if (res.ok) {
        playSuccessChime();
        setToastMsg('Full balance marked as paid.');
        await fetchCustomers();
      }
    } finally {
      setSavingPayment(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCustomer || savingPayment) return;
    const amt = parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    setSavingPayment(true);
    try {
      const res = await fetch('/api/vendor/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: currentCustomer.id,
          amount: amt,
          method: payMethod,
          note: payNote.trim() || undefined,
        }),
      });
      if (res.ok) {
        playSuccessChime();
        setPayNote('');
        setToastMsg(`Recorded ₹${amt.toFixed(0)} (${payMethod.toUpperCase()}) payment.`);
        await fetchCustomers();
      }
    } finally {
      setSavingPayment(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    const res = await fetch(`/api/vendor/payments?id=${paymentId}`, { method: 'DELETE' });
    if (res.ok) {
      playUndoChime();
      setToastMsg('Payment reversed.');
      await fetchCustomers();
    }
  };

  const getCustomerInvoiceText = (c: Customer) => {
    const prefix = `${activeMonth}-`;
    const monthDeliveries = (c.deliveries || []).filter((d) => d.deliveryDate.startsWith(prefix));
    const deliveredDays = new Set(
      monthDeliveries.filter((d) => d.action !== 'absent' && d.quantity > 0).map((d) => d.deliveryDate)
    ).size;
    const absentDays = monthDeliveries.filter((d) => d.action === 'absent').length;
    const totalDeliveredQty = monthDeliveries.reduce(
      (sum, d) => sum + (d.action === 'absent' ? 0 : d.quantity),
      0
    );

    const cleanUpi = business.upiPhone ? business.upiPhone.replace(/[^0-9]/g, '') : '';
    const upiLine =
      cleanUpi && c.pendingBalance > 0
        ? `\n\n📲 *Pay via UPI:* upi://pay?pa=${cleanUpi}@upi&pn=${encodeURIComponent(business.businessName)}&am=${c.pendingBalance.toFixed(0)}`
        : '';

    const lines: string[] = [
      `🙏 *Namaste ${c.customerName}*,`,
      ``,
      `*${business.businessName} - ${monthLabel} Bill* 📋`,
      `${c.flatNumber} (${activeRoute.name})`,
      `-----------------------------------`,
      `${trade.icon} *${trade.item} Rate:* ₹${business.unitRate}/${trade.label}`,
    ];

    if (deliveredDays > 0) {
      lines.push(`📅 *Logged Deliveries (${monthLabel}):* ${formatQty(totalDeliveredQty)} ${trade.short} across ${deliveredDays} day(s)`);
    } else if (c.dailyQuantity > 0) {
      lines.push(`${trade.icon} *Regular Daily Supply:* ${formatQty(c.dailyQuantity)} ${trade.short}/day`);
    }
    if (absentDays > 0) lines.push(`🏖️ *Leaves (Chhutti):* ${absentDays} day(s)`);
    if (c.totalPaid > 0) lines.push(`✅ *Already Paid:* ₹${c.totalPaid.toFixed(0)}`);
    lines.push(`💰 *Pending Balance Payable:* ₹${c.pendingBalance.toFixed(0)}${upiLine}`);
    lines.push(``);
    lines.push(`_Generated hands-free via RozHisaab Vyapari Console_`);
    return lines.join('\n');
  };

  const getCustomerWhatsAppShareUrl = (c: Customer) => {
    const message = getCustomerInvoiceText(c);
    const cleanPhone = c.phone ? c.phone.replace(/[^0-9]/g, '') : '';
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
  };

  const totalRouteBilled = customers.reduce((sum, c) => sum + (c.totalBilled || 0), 0);
  const totalRoutePaid = customers.reduce((sum, c) => sum + (c.totalPaid || 0), 0);
  const totalRoutePending = customers.reduce((sum, c) => sum + (c.pendingBalance || 0), 0);
  const pendingCustomers = customers.filter((c) => c.pendingBalance > 0);
  const settledCount = customers.length - pendingCustomers.length;
  const collectionPct =
    totalRouteBilled > 0 ? Math.min(100, Math.round((totalRoutePaid / totalRouteBilled) * 100)) : 100;

  const filteredCustomers = customers.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (q && !`${c.flatNumber} ${c.customerName} ${c.phone || ''}`.toLowerCase().includes(q)) {
      return false;
    }
    if (billFilter === 'pending') return c.pendingBalance > 0;
    if (billFilter === 'settled') return c.pendingBalance <= 0;
    return true;
  });

  const handleCopyAllReminders = () => {
    if (pendingCustomers.length === 0) return;
    const cleanUpi = business.upiPhone ? business.upiPhone.replace(/[^0-9]/g, '') : '';
    const lines = [
      `📋 *${business.businessName} — Pending Dues (${monthLabel})*`,
      `Route: ${activeRoute.name}`,
      `-----------------------------------`,
      ...pendingCustomers.map(
        (c, i) => `${i + 1}. ${c.flatNumber} (${c.customerName}): ₹${c.pendingBalance.toFixed(0)}`
      ),
      `-----------------------------------`,
      `💰 *Total Pending:* ₹${totalRoutePending.toFixed(0)} across ${pendingCustomers.length} flat(s)`,
      ...(cleanUpi ? [`📲 *UPI:* ${cleanUpi}@upi`] : []),
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    playSuccessChime();
    setBulkCopied(true);
    setToastMsg(`Copied pending dues summary for ${pendingCustomers.length} flat(s).`);
    setTimeout(() => setBulkCopied(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Bills &amp; Collections
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {activeRoute.name} • Share WhatsApp bills, show UPI QR, and track vasooli progress
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {pendingCustomers.length > 0 && (
            <button
              type="button"
              onClick={handleCopyAllReminders}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-2xs transition-colors"
            >
              {bulkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{bulkCopied ? 'Summary Copied!' : `Copy ${pendingCustomers.length} Pending Dues`}</span>
            </button>
          )}
          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-2xs">
            <button onClick={() => setActiveMonth((m) => shiftMonth(m, -1))} className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-extrabold text-slate-900 px-3 min-w-[110px] text-center">{monthLabel}</span>
            <button onClick={() => setActiveMonth((m) => shiftMonth(m, 1))} className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Route Vasooli Progress Card */}
      {customers.length > 0 && (
        <div className="surface-card rounded-3xl p-5 space-y-3">
          <div className="grid grid-cols-3 gap-3 text-left">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Total Billed</span>
              <span className="text-lg font-extrabold text-slate-900 tabular-nums">₹{totalRouteBilled.toFixed(0)}</span>
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Collected</span>
              <span className="text-lg font-extrabold text-emerald-700 tabular-nums">₹{totalRoutePaid.toFixed(0)}</span>
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase block">Pending Dues</span>
              <span className="text-lg font-extrabold text-amber-700 tabular-nums">₹{totalRoutePending.toFixed(0)}</span>
            </div>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-700">Collection Progress ({collectionPct}%)</span>
              <span className="text-emerald-700">
                {settledCount} of {customers.length} flat{customers.length === 1 ? '' : 's'} settled
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${collectionPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Flat Selector */}
        <div className="md:col-span-5 lg:col-span-4 surface-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
              Select Flat
            </label>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl text-[11px] font-bold">
              {(['all', 'pending', 'settled'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setBillFilter(tab)}
                  className={`px-2 py-1 rounded-lg capitalize transition-colors ${
                    billFilter === tab ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {tab === 'all' ? `All (${customers.length})` : tab === 'pending' ? `Due (${pendingCustomers.length})` : `Paid (${settledCount})`}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search flat or customer..."
              className="w-full pl-8 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="flex md:flex-col gap-2 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
            {loadingCustomers ? (
              <div className="space-y-2 w-full animate-pulse">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-16 rounded-2xl bg-slate-100" />
                ))}
              </div>
            ) : filteredCustomers.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6 bg-slate-50 rounded-2xl w-full">
                No flats match this filter.
              </p>
            ) : filteredCustomers.map((c) => {
              const isPaid = c.pendingBalance <= 0;
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedCustomerId(c.id)}
                  className={`p-3.5 rounded-2xl flex items-center justify-between border transition-all text-left flex-shrink-0 md:flex-shrink w-full ${
                    selectedCustomerId === c.id
                      ? 'border-emerald-600 bg-emerald-50/80 shadow-xs'
                      : 'border-slate-200/80 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black bg-slate-900 text-white px-2 py-0.5 rounded-lg font-mono">
                        {c.flatNumber}
                      </span>
                      <span className="text-sm font-bold text-slate-900">{c.customerName}</span>
                    </div>
                    <span className="text-xs text-slate-500 font-medium mt-1 block">
                      {c.dailyQuantity > 0 ? `Daily: ${formatQty(c.dailyQuantity)} ${trade.short}/day` : 'On demand'}
                    </span>
                  </div>
                  <div className="text-right">
                    {isPaid ? (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Paid
                      </span>
                    ) : (
                      <span className="text-xs font-black text-emerald-700 block">₹{c.pendingBalance.toFixed(0)}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Invoice & Event-Sourced Payment Recorder */}
        <div className="md:col-span-7 lg:col-span-8 space-y-5">
          {loadingCustomers && !currentCustomer ? (
            <div className="surface-card rounded-3xl p-6 animate-pulse space-y-4">
              <div className="h-7 w-48 bg-slate-200 rounded" />
              <div className="h-32 bg-slate-100 rounded-2xl" />
              <div className="h-11 bg-slate-200 rounded-2xl" />
            </div>
          ) : currentCustomer ? (
            <>
              <div className="surface-card rounded-3xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <span className="text-xs font-semibold text-slate-400">Customer Invoice ({monthLabel}):</span>
                    <h2 className="text-lg font-black text-slate-900">
                      {currentCustomer.flatNumber} — {currentCustomer.customerName}
                    </h2>
                  </div>
                  <div className="flex items-center gap-4 text-right">
                    <div>
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Billed</span>
                      <span className="text-sm font-black text-slate-700">₹{currentCustomer.totalBilled.toFixed(0)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Paid</span>
                      <span className="text-sm font-black text-blue-600">₹{currentCustomer.totalPaid.toFixed(0)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Pending</span>
                      <span className="text-2xl font-black text-emerald-600 flex items-center justify-end">
                        <IndianRupee className="w-5 h-5 stroke-[2.5]" />
                        {currentCustomer.pendingBalance.toFixed(0)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-5 font-mono text-xs text-slate-800 whitespace-pre-line shadow-inner">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-sans font-bold text-xs mb-3">
                    <MessageSquare className="w-4 h-4" />
                    Flat WhatsApp Bill Preview:
                  </div>
                  {getCustomerInvoiceText(currentCustomer)}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <a
                    href={getCustomerWhatsAppShareUrl(currentCustomer)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold py-3.5 px-5 rounded-2xl flex items-center justify-center gap-2 text-sm shadow-md shadow-emerald-600/20 transition-all"
                  >
                    <Send className="w-4 h-4" />
                    <span>WhatsApp Bill Bhejein</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                  </a>

                  <button
                    onClick={() => handleMarkFullyPaid(currentCustomer.id)}
                    disabled={savingPayment || currentCustomer.pendingBalance <= 0}
                    className="bg-blue-600 hover:bg-blue-700 disabled:bg-emerald-100 disabled:text-emerald-700 active:scale-95 text-white font-bold py-3.5 px-5 rounded-2xl flex items-center justify-center gap-2 text-sm shadow-md shadow-blue-600/20 transition-all"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{currentCustomer.pendingBalance <= 0 ? 'Cleared / Paid' : savingPayment ? 'Updating...' : 'Mark Full Paid'}</span>
                  </button>

                  <button
                    onClick={() => copyToClipboard(getCustomerInvoiceText(currentCustomer))}
                    className="bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 font-bold py-3.5 px-5 rounded-2xl flex items-center justify-center gap-2 text-sm transition-all"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Scannable UPI QR & Printable Customer Receipt */}
              {business.upiPhone && (
                <UpiQrCard
                  upiLink={`upi://pay?pa=${business.upiPhone.replace(/[^0-9]/g, '')}@upi&pn=${encodeURIComponent(business.businessName)}&am=${currentCustomer.pendingBalance.toFixed(0)}&cu=INR`}
                  payeeName={business.businessName}
                  amount={currentCustomer.pendingBalance}
                  title={`${currentCustomer.flatNumber} — ${currentCustomer.customerName}`}
                  subtitle={`${activeRoute.name} • ${monthLabel}`}
                  summaryLines={[
                    `Trade: ${trade.item} (₹${business.unitRate}/${trade.label})`,
                    `Total Billed: ₹${currentCustomer.totalBilled.toFixed(0)}`,
                    `Total Paid: ₹${currentCustomer.totalPaid.toFixed(0)}`,
                    `Pending Balance: ₹${currentCustomer.pendingBalance.toFixed(0)}`,
                  ]}
                  accent="emerald"
                />
              )}

              {/* Partial / Full Payment Recorder + Immutable Payment Audit History */}
              <div className="surface-card rounded-3xl p-6 space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    <span>Record Vasooli / Partial Payment</span>
                  </h3>
                  <span className="text-xs text-slate-400 font-semibold">
                    {currentCustomer.payments?.length || 0} payment(s)
                  </span>
                </div>

                <form onSubmit={handleRecordPayment} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    placeholder="Amount (₹)"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="font-bold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as 'upi' | 'cash' | 'bank')}
                    className="font-bold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank">Bank Transfer</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Note (e.g. Nov partial)"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    className="font-medium text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 active:scale-95 text-white font-bold py-2.5 px-4 rounded-xl shadow-xs transition-all"
                  >
                    {savingPayment ? 'Saving...' : 'Save Payment'}
                  </button>
                </form>

                {currentCustomer.payments && currentCustomer.payments.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    {currentCustomer.payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-xl">
                        <div>
                          <span className="font-black text-emerald-700">₹{p.amount.toFixed(0)}</span>
                          <span className="text-slate-400 mx-1.5">•</span>
                          <span className="uppercase font-bold text-slate-600">{p.method}</span>
                          {p.note && <span className="text-slate-500 ml-1.5">({p.note})</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-slate-400">
                            {new Date(p.paidAt).toLocaleDateString('en-IN')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setPaymentToDelete(p)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-lg transition-colors"
                            title="Reverse payment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white border border-slate-200/80 rounded-3xl p-8 text-center text-xs text-slate-400">
              No flats on this route yet. Add a flat from Route Run or Settings.
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(paymentToDelete)}
        title="Reverse Customer Payment?"
        description={
          currentCustomer
            ? `Reversing this payment will restore ${currentCustomer.flatNumber}'s pending receivable balance.`
            : 'Reversing this payment will restore the customer pending balance.'
        }
        summaryLeft={paymentToDelete ? `${paymentToDelete.method.toUpperCase()} Receipt` : ''}
        summaryRight={paymentToDelete ? `₹${paymentToDelete.amount.toFixed(0)}` : ''}
        confirmLabel="Reverse Payment"
        onCancel={() => setPaymentToDelete(null)}
        onConfirm={async () => {
          if (!paymentToDelete) return;
          const id = paymentToDelete.id;
          setPaymentToDelete(null);
          await handleDeletePayment(id);
        }}
      />

      {toastMsg && (
        <UndoToast message={toastMsg} onDismiss={() => setToastMsg(null)} durationSeconds={4} />
      )}
    </div>
  );
}
