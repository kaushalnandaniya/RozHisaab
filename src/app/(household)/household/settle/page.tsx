'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useHousehold } from '@/components/household/HouseholdContext';
import {
  Send,
  Copy,
  Check,
  MessageSquare,
  IndianRupee,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Trash2
} from 'lucide-react';
import { playSuccessChime, playUndoChime } from '@/lib/chime';
import { formatMonthLabel, isValidMonth, monthOf, shiftMonth } from '@/lib/dates';
import UpiQrCard from '@/components/UpiQrCard';
import UndoToast from '@/components/UndoToast';

interface Vendor {
  id: string;
  category: string;
  displayName: string;
  icon?: string;
  vendorPhone?: string;
  unit: string;
  unitRate: number;
}

interface HouseholdPayment {
  id: string;
  amount: number;
  method: string;
  note?: string;
  paidAt: string;
}

export default function HouseholdSettlePage() {
  const { household } = useHousehold();
  const [activeMonth, setActiveMonth] = useState<string>(() => monthOf());
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  const [summary, setSummary] = useState<any | null>(null);
  const [billBreakdown, setBillBreakdown] = useState<{ totalCharges: number; advancesOnly: number; totalPaid: number }>({
    totalCharges: 0,
    advancesOnly: 0,
    totalPaid: 0,
  });
  const [shareUrl, setShareUrl] = useState<string>('');
  const [payments, setPayments] = useState<HouseholdPayment[]>([]);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingPayment, setSavingPayment] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Record payment form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'upi' | 'cash' | 'bank'>('upi');
  const [payNote, setPayNote] = useState('');

  const monthLabel = formatMonthLabel(activeMonth);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qMonth = params.get('month');
    const qVendor = params.get('vendorId');
    if (qMonth && isValidMonth(qMonth)) setActiveMonth(qMonth);
    if (qVendor) setSelectedVendorId(qVendor);
  }, []);

  const fetchVendors = useCallback(async () => {
    try {
      const res = await fetch('/api/household/vendors', { cache: 'no-store' });
      const data = await res.json();
      if (data.vendors && data.vendors.length > 0) {
        setVendors(data.vendors);
        setSelectedVendorId((prev) =>
          prev && data.vendors.some((v: Vendor) => v.id === prev) ? prev : data.vendors[0].id
        );
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchSettlement = useCallback(async (vendorId: string, monthStr: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/household/settle?vendorId=${vendorId}&month=${monthStr}`, { cache: 'no-store' });
      const data = await res.json();
      setSummary(data.summary || null);
      setBillBreakdown({
        totalCharges: Number(data.totalCharges) || 0,
        advancesOnly: Number(data.advancesOnly) || 0,
        totalPaid: Number(data.totalPaid) || 0,
      });
      setShareUrl(data.shareUrl || '');
      setPayments(data.payments || []);
      if (data.summary?.totalAmountPayable > 0) {
        setPayAmount(String(Math.round(data.summary.totalAmountPayable)));
      } else {
        setPayAmount('');
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchVendors();
  }, [household.id, fetchVendors]);

  useEffect(() => {
    if (selectedVendorId) {
      fetchSettlement(selectedVendorId, activeMonth);
    }
  }, [selectedVendorId, activeMonth, fetchSettlement]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    playSuccessChime();
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendorId || savingPayment) return;
    const amt = parseFloat(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;

    setSavingPayment(true);
    try {
      const res = await fetch('/api/household/settle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: selectedVendorId,
          month: activeMonth,
          amount: amt,
          method: payMethod,
          note: payNote.trim() || undefined,
        }),
      });
      if (res.ok) {
        playSuccessChime();
        setPayNote('');
        setToastMsg(`Recorded ₹${amt.toFixed(0)} (${payMethod.toUpperCase()}) payment.`);
        await fetchSettlement(selectedVendorId, activeMonth);
      }
    } finally {
      setSavingPayment(false);
    }
  };

  const handleDeletePayment = async (paymentId: string) => {
    if (!selectedVendorId) return;
    const res = await fetch(`/api/household/settle?id=${paymentId}`, { method: 'DELETE' });
    if (res.ok) {
      playUndoChime();
      setToastMsg('Payment reversed.');
      await fetchSettlement(selectedVendorId, activeMonth);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Settle Bills
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Share date-wise WhatsApp summaries, scan UPI QR, and record payments
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-2xs self-start sm:self-auto">
          <button onClick={() => setActiveMonth((m) => shiftMonth(m, -1))} className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-extrabold text-slate-900 px-3 min-w-[110px] text-center">{monthLabel}</span>
          <button onClick={() => setActiveMonth((m) => shiftMonth(m, 1))} className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        <div className="md:col-span-5 lg:col-span-4 bg-white border border-slate-200/80 rounded-3xl p-5 shadow-xs space-y-3">
          <label className="text-xs font-extrabold text-slate-500 uppercase tracking-wider block">
            Kiska Hisaab Bhejna Hai?
          </label>
          <div className="flex md:flex-col gap-2 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
            {vendors.map((v) => (
              <button
                key={v.id}
                onClick={() => setSelectedVendorId(v.id)}
                className={`p-3.5 rounded-2xl flex items-center gap-3 border transition-all text-left flex-shrink-0 md:flex-shrink w-full ${
                  selectedVendorId === v.id
                    ? 'border-blue-600 bg-blue-50/80 shadow-xs'
                    : 'border-slate-200/80 bg-white hover:bg-slate-50'
                }`}
              >
                <span className="text-3xl">{v.icon}</span>
                <div className="flex-1 truncate">
                  <span className="text-sm font-bold text-slate-900 block truncate">{v.displayName}</span>
                  <span className="text-xs text-slate-500 font-medium">Rate: ₹{v.unitRate}/{v.unit}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-7 lg:col-span-8 space-y-5">
          {loading && !summary ? (
            <div className="bg-white border border-slate-200/80 rounded-3xl p-8 text-center text-xs text-slate-400">
              Calculating {monthLabel} settlement...
            </div>
          ) : summary && (
            <>
              <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div>
                    <span className="text-xs font-semibold text-slate-400">Payable To Vendor ({summary.month}):</span>
                    <h2 className="text-lg font-black text-slate-900">{summary.displayName}</h2>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-semibold text-slate-400 block">Balance Payable:</span>
                    <span className="text-2xl font-black text-blue-600 flex items-center justify-end">
                      <IndianRupee className="w-5 h-5 stroke-[2.5]" />
                      {summary.totalAmountPayable.toFixed(0)}
                    </span>
                  </div>
                </div>

                <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-5 font-mono text-xs text-slate-800 whitespace-pre-line shadow-inner">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-sans font-bold text-xs mb-3">
                    <MessageSquare className="w-4 h-4" />
                    WhatsApp Message Preview:
                  </div>
                  {summary.whatsappMessage}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold py-3.5 px-5 rounded-2xl flex items-center justify-center gap-2 text-sm shadow-md shadow-emerald-600/20 transition-all"
                  >
                    <Send className="w-4 h-4" />
                    <span>WhatsApp Pe Bhejein</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                  </a>

                  {summary.upiPaymentLink && (
                    <a
                      href={summary.upiPaymentLink}
                      className="bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold py-3.5 px-5 rounded-2xl flex items-center justify-center gap-2 text-sm shadow-md shadow-indigo-600/20 transition-all"
                    >
                      <IndianRupee className="w-4 h-4" />
                      <span>Pay via UPI</span>
                    </a>
                  )}

                  <button
                    onClick={() => copyToClipboard(summary.whatsappMessage)}
                    className="bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 font-bold py-3.5 px-5 rounded-2xl flex items-center justify-center gap-2 text-sm transition-all"
                  >
                    {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copied ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Scannable UPI QR & Printable Receipt Card */}
              {summary.upiPaymentLink && (
                <UpiQrCard
                  upiLink={summary.upiPaymentLink}
                  payeeName={summary.displayName}
                  amount={summary.totalAmountPayable}
                  title={`${summary.displayName} — Settlement`}
                  subtitle={`${household.name} • ${monthLabel}`}
                  summaryLines={[
                    `Total Quantity: ${summary.totalQuantity} ${summary.unit}`,
                    `Rate: ₹${summary.unitRate}/${summary.unit}`,
                    `Gross Billed: ₹${billBreakdown.totalCharges.toFixed(0)}`,
                    ...(billBreakdown.advancesOnly > 0 ? [`Advances Deducted: -₹${billBreakdown.advancesOnly.toFixed(0)}`] : []),
                    ...(billBreakdown.totalPaid > 0 ? [`Payments Recorded: -₹${billBreakdown.totalPaid.toFixed(0)}`] : []),
                    `Net Payable: ₹${summary.totalAmountPayable.toFixed(0)}`,
                  ]}
                  accent="blue"
                />
              )}

              {/* Record Settlement Payment Card (Event-Sourced HouseholdPayment) */}
              <div className="bg-white border border-slate-200/80 rounded-3xl p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                    <span>Record Payment ({monthLabel})</span>
                  </h3>
                  <span className="text-xs text-slate-400 font-semibold">{payments.length} recorded</span>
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
                    placeholder="Note (optional)"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    className="font-medium text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 active:scale-95 text-white font-bold py-2.5 px-4 rounded-xl shadow-xs transition-all"
                  >
                    {savingPayment ? 'Saving...' : 'Mark Paid'}
                  </button>
                </form>

                {payments.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    {payments.map((p) => (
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
                            onClick={() => handleDeletePayment(p.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 rounded-lg"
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
          )}
        </div>
      </div>

      {toastMsg && (
        <UndoToast message={toastMsg} onDismiss={() => setToastMsg(null)} durationSeconds={4} />
      )}
    </div>
  );
}
