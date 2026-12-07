'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import MicButton from '@/components/MicButton';
import CustomerCalendarModal from '@/components/CustomerCalendarModal';
import {
  Sparkles,
  IndianRupee,
  Send,
  Plus,
  CheckCircle2,
  X,
  Calendar,
  Link2,
  CheckCheck,
  AlertTriangle,
  Search,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Check,
  Wallet,
  RotateCcw,
  Mic
} from 'lucide-react';
import { playSuccessChime, playUndoChime, playWarningChime } from '@/lib/chime';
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
  confirmationStatus?: string;
  disputeNote?: string | null;
}

interface Customer {
  id: string;
  flatNumber: string;
  customerName: string;
  phone?: string;
  dailyQuantity: number;
  linkedHouseholdCode?: string | null;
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
  loadingCustomers?: boolean;
  bulkBusy?: boolean;
  vendorBatchNotice: any[] | null;
  addedCustomerNotice?: any | null;
  queryAnswer?: { title: string; summary: string } | null;
  addFlatSignal?: number;
  onTranscript: (text: string, intentHint?: string) => void;
  onBulkDeliver?: () => Promise<void> | void;
  onQuickFeedback?: (
    message: string,
    undo?: { customerId: string; deliveryId: string }
  ) => void;
  onRefreshCustomers: () => Promise<void> | void;
  onOpenOnboarding: () => void;
}

type RouteFilter = 'all' | 'remaining' | 'done' | 'dues';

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
  loadingCustomers = false,
  bulkBusy = false,
  vendorBatchNotice,
  addedCustomerNotice,
  queryAnswer,
  addFlatSignal = 0,
  onTranscript,
  onBulkDeliver,
  onQuickFeedback,
  onRefreshCustomers,
}: VendorDashboardProps) {
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [selectedCalendarCustomerId, setSelectedCalendarCustomerId] = useState<string | null>(null);
  const [quickBusyId, setQuickBusyId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [routeFilter, setRouteFilter] = useState<RouteFilter>('all');

  // Quick Collect Payment Modal state
  const [collectingCustomer, setCollectingCustomer] = useState<Customer | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<'upi' | 'cash' | 'bank'>('upi');
  const [collectNote, setCollectNote] = useState('');
  const [collectSaving, setCollectSaving] = useState(false);
  const [collectError, setCollectError] = useState<string | null>(null);

  // Edit flat modal (flatNumber, name, phone, dailyQuantity, linkedHouseholdCode)
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editFlat, setEditFlat] = useState('');
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editSyncCode, setEditSyncCode] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  // Add flat modal
  const [newFlat, setNewFlat] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newQty, setNewQty] = useState('1.5');
  const [newSyncCode, setNewSyncCode] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [showFloatingMic, setShowFloatingMic] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowFloatingMic(window.scrollY > 360);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (addFlatSignal > 0) {
      setShowAddCustomerModal(true);
    }
  }, [addFlatSignal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddCustomerModal(false);
        setEditingCustomer(null);
        setCollectingCustomer(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const trade = tradeMeta(vendorCategory);
  const today = todayISO();
  const yesterday = shiftISODate(today, -1);
  const isToday = selectedDate === today;
  const isYesterday = selectedDate === yesterday;
  const dateHeading = isToday ? 'Today' : isYesterday ? 'Yesterday' : formatDayLabel(selectedDate);

  const voiceExamples = [
    {
      label: '🛵 Multi-Flat Round',
      text:
        vendorCategory === 'water'
          ? 'Flat 402 do can, Flat 501 ek can, Flat 104 chhutti'
          : vendorCategory === 'tiffin'
          ? 'Flat 402 do tiffin, Flat 501 ek tiffin, Flat 104 chhutti'
          : 'Flat 402 dedh litre, Flat 501 do litre, Flat 104 chhutti',
    },
    { label: `${trade.icon} Extra Delivery`, text: `Gupta ji ko 2 ${trade.spokenUnit} extra diya aaj` },
    { label: '➕ Add New Flat', text: 'Add 405 flat number Nandaniya ji' },
    { label: '❓ Flat Balance', text: 'Flat 402 ka kitna pending balance hai?' },
    { label: '💰 Total Vasooli', text: 'Total vasooli kitni baaki hai?' },
    { label: '↩️ Undo Last', text: 'Arrey galat ho gaya, cancel karo' },
  ];

  // Precompute day aggregates once per (customers, selectedDate) for smooth rendering on large towers
  const {
    dayAggregates,
    deliveredFlatsCount,
    absentFlatsCount,
    eligibleBulkCount,
    remainingCount,
    duesCount,
    totalReceivables,
  } = useMemo(() => {
    const map = new Map<
      string,
      {
        totalQty: number;
        isAbsent: boolean;
        isExtra: boolean;
        count: number;
        confirmationStatus: string;
        disputeNote: string | null;
      }
    >();
    let delivered = 0;
    let absent = 0;
    let eligibleBulk = 0;
    let remaining = 0;
    let dues = 0;
    let receivables = 0;

    for (const c of customers) {
      const bal = c.pendingBalance || 0;
      receivables += bal;
      if (bal > 0) dues += 1;

      const rows = (c.deliveries || []).filter((d) => d.deliveryDate === selectedDate);
      if (rows.length === 0) {
        remaining += 1;
        if (c.dailyQuantity > 0) eligibleBulk += 1;
        continue;
      }

      const totalQty = rows.reduce((sum, r) => sum + (r.action === 'absent' ? 0 : r.quantity), 0);
      const isAbsent = totalQty === 0 && rows.some((r) => r.action === 'absent');
      const isExtra =
        !isAbsent &&
        (rows.some((r) => r.action === 'extra') || (c.dailyQuantity > 0 && totalQty > c.dailyQuantity));
      const disputedRow = rows.find((r) => r.confirmationStatus === 'disputed');
      const confirmationStatus = disputedRow
        ? 'disputed'
        : rows.some((r) => r.confirmationStatus === 'pending')
        ? 'pending'
        : rows.some((r) => r.confirmationStatus === 'confirmed')
        ? 'confirmed'
        : 'unlinked';

      map.set(c.id, {
        totalQty,
        isAbsent,
        isExtra,
        count: rows.length,
        confirmationStatus,
        disputeNote: disputedRow?.disputeNote || null,
      });

      if (isAbsent) absent += 1;
      else if (totalQty > 0) delivered += 1;
    }

    return {
      dayAggregates: map,
      deliveredFlatsCount: delivered,
      absentFlatsCount: absent,
      eligibleBulkCount: eligibleBulk,
      remainingCount: remaining,
      duesCount: dues,
      totalReceivables: receivables,
    };
  }, [customers, selectedDate]);

  const completedCount = deliveredFlatsCount + absentFlatsCount;
  const completionPct = customers.length > 0 ? Math.round((completedCount / customers.length) * 100) : 0;

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (q) {
        const hay = `${c.flatNumber} ${c.customerName} ${c.phone || ''} ${c.linkedHouseholdCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const agg = dayAggregates.get(c.id);
      if (routeFilter === 'remaining') return !agg;
      if (routeFilter === 'done') return Boolean(agg);
      if (routeFilter === 'dues') return (c.pendingBalance || 0) > 0;
      return true;
    });
  }, [customers, searchQuery, routeFilter, dayAggregates]);

  const selectedCalendarCustomer = selectedCalendarCustomerId
    ? customers.find((c) => c.id === selectedCalendarCustomerId) || null
    : null;

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setEditFlat(c.flatNumber);
    setEditName(c.customerName);
    setEditPhone(c.phone || '');
    setEditQty(String(c.dailyQuantity));
    setEditSyncCode(c.linkedHouseholdCode || '');
  };

  const handleSaveEditCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setEditSaving(true);
    try {
      await fetch('/api/vendor/customers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: editingCustomer.id,
          flatNumber: editFlat.trim() || editingCustomer.flatNumber,
          customerName: editName.trim() || 'Resident',
          phone: editPhone.trim(),
          dailyQuantity: parseFloat(editQty) || 0,
          linkedHouseholdCode: editSyncCode.trim().toUpperCase(),
        }),
      });
      playSuccessChime();
      setEditingCustomer(null);
      await onRefreshCustomers();
    } finally {
      setEditSaving(false);
    }
  };

  const handleQuickLog = async (
    customer: Customer,
    qty: number,
    isAbsent: boolean = false,
    mode: 'add' | 'set' = 'add'
  ) => {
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
          mode: isAbsent ? 'set' : mode,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        playSuccessChime();
        await onRefreshCustomers();
        const label = isAbsent
          ? `${cLabel(customer)} marked Chhutti`
          : `Logged ${formatQty(qty)} ${trade.short} for ${cLabel(customer)}`;
        onQuickFeedback?.(
          label,
          data.deliveryId ? { customerId: customer.id, deliveryId: data.deliveryId } : undefined
        );
      } else {
        playWarningChime();
        onQuickFeedback?.(data.error || 'Could not update delivery.');
      }
    } catch (e) {
      console.error(e);
      playWarningChime();
      onQuickFeedback?.('Network error while saving delivery.');
    } finally {
      setQuickBusyId(null);
    }
  };

  const cLabel = (c: Customer) => `${c.flatNumber} (${c.customerName})`;

  const handleClearDay = async (customerId: string, date: string) => {
    setQuickBusyId(customerId);
    try {
      const res = await fetch('/api/vendor/customers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          deliveryDate: date,
          clearDate: true,
        }),
      });
      if (res.ok) {
        playUndoChime();
        await onRefreshCustomers();
        const cust = customers.find((x) => x.id === customerId);
        onQuickFeedback?.(`Cleared delivery for ${cust ? cLabel(cust) : 'flat'}.`);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setQuickBusyId(null);
    }
  };

  const openCollectModal = (c: Customer) => {
    setCollectingCustomer(c);
    setCollectAmount(c.pendingBalance > 0 ? String(Math.round(c.pendingBalance)) : '');
    setCollectMethod('upi');
    setCollectNote('');
    setCollectError(null);
  };

  const handleCollectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collectingCustomer) return;
    const amt = parseFloat(collectAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setCollectError('Enter a valid amount greater than ₹0.');
      return;
    }

    setCollectSaving(true);
    setCollectError(null);
    try {
      const res = await fetch('/api/vendor/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: collectingCustomer.id,
          amount: amt,
          method: collectMethod,
          note: collectNote.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCollectError(data.error || 'Could not record payment.');
        return;
      }

      playSuccessChime();
      const clearedAll = data.customer?.pendingBalance <= 0;
      if (clearedAll) {
        confetti({ particleCount: 35, spread: 60, origin: { y: 0.75 } });
      }
      onQuickFeedback?.(
        `Collected ₹${amt.toFixed(0)} (${collectMethod.toUpperCase()}) from ${cLabel(collectingCustomer)}.`
      );
      setCollectingCustomer(null);
      await onRefreshCustomers();
    } catch {
      setCollectError('Network error while recording payment.');
    } finally {
      setCollectSaving(false);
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
          mode: 'set',
        }),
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
          linkedHouseholdCode: newSyncCode.trim().toUpperCase() || undefined,
          pendingBalance: 0,
        }),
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
      setNewSyncCode('');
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

    const text = `🙏 *Namaste ${c.customerName}*,\n\n*${businessName} - Bill Summary* 📋\nRoute: ${routeName}\n${c.flatNumber}\n-----------------------------------\n${dailyLine}💰 *Total Pending Balance:* ₹${c.pendingBalance.toFixed(0)}${upiLine}\n\n_Generated via RozHisaab_`;
    const cleanPhone = c.phone ? c.phone.replace(/[^0-9]/g, '') : '';
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="space-y-6">
      {/* Top Clean Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            {routeName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {businessName} • Rate ₹{merchantRate}/{trade.label} • {dateHeading}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onBulkDeliver && (
            <button
              type="button"
              onClick={() => onBulkDeliver()}
              disabled={bulkBusy || eligibleBulkCount === 0}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 active:scale-95 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xs transition-all flex items-center gap-1.5"
              title={`Deliver regular daily quantity to ${eligibleBulkCount} unlogged flats`}
            >
              <CheckCheck className="w-4 h-4" />
              <span>
                {bulkBusy
                  ? 'Logging...'
                  : eligibleBulkCount > 0
                  ? `Mark ${eligibleBulkCount} Regulars Delivered`
                  : 'All Regulars Logged'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setAddError(null);
              setShowAddCustomerModal(true);
            }}
            className="bg-white hover:bg-slate-50 active:scale-95 text-slate-800 border border-slate-200 text-xs font-bold px-3.5 py-2.5 rounded-xl shadow-2xs transition-all flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 text-emerald-600" />
            <span>Add Flat</span>
          </button>
        </div>
      </div>

      {/* 4 Clean KPI Cards + Route Progress */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="surface-card rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Round Progress</span>
            <span className="text-xs font-extrabold text-emerald-700 tabular-nums">{completionPct}%</span>
          </div>
          <div className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
            {completedCount} / {customers.length} flats
          </div>
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-600 rounded-full transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <span className="text-xs font-semibold text-slate-500 block">Remaining ({dateHeading})</span>
          <span className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5 block">
            {remainingCount}
          </span>
          <span className="text-[11px] text-slate-400 font-medium">Not logged yet</span>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <span className="text-xs font-semibold text-slate-500 block">On Leave (Chhutti)</span>
          <span className="text-2xl font-extrabold text-amber-600 tabular-nums mt-0.5 block">
            {absentFlatsCount}
          </span>
          <span className="text-[11px] text-slate-400 font-medium">{deliveredFlatsCount} delivered</span>
        </div>

        <Link
          href="/vendor/invoices"
          className="bg-gradient-to-br from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-2xl p-4 shadow-md shadow-emerald-600/20 transition-all flex flex-col justify-between"
        >
          <span className="text-xs font-semibold text-emerald-100">Total Vasooli Due</span>
          <div className="text-2xl font-extrabold tabular-nums flex items-center mt-0.5">
            <IndianRupee className="w-5 h-5 stroke-[2.5]" />
            <span>{totalReceivables.toFixed(0)}</span>
          </div>
          <span className="text-[11px] text-emerald-100 font-medium">{duesCount} flats with dues →</span>
        </Link>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Clean Voice Route Station */}
        <div id="vendor-voice-station" className="lg:col-span-5 space-y-4 lg:sticky lg:top-20 scroll-mt-20">
          <div className="surface-card rounded-3xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Voice Route Log</h2>
                <p className="text-xs text-slate-500">Speak multiple flats at once or ask dues</p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
                {dateHeading}
              </span>
            </div>

            <MicButton
              onTranscriptComplete={onTranscript}
              isProcessing={isProcessing}
              variant="vendor"
              examples={voiceExamples}
            />
          </div>

          {queryAnswer && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-2xs animate-fade-in">
              <div className="flex items-center gap-2 text-amber-900 font-extrabold text-xs mb-1">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>{queryAnswer.title}</span>
              </div>
              <p className="text-sm text-amber-950 font-medium leading-relaxed">{queryAnswer.summary}</p>
            </div>
          )}

          {vendorBatchNotice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-2xs animate-fade-in space-y-2">
              <div className="flex items-center gap-1.5 text-emerald-900 font-extrabold text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Route Updated ({vendorBatchNotice.length} flat{vendorBatchNotice.length === 1 ? '' : 's'})</span>
              </div>
              <div className="space-y-1">
                {vendorBatchNotice.map((d, i) => (
                  <div key={i} className="text-xs text-emerald-900 flex items-center justify-between">
                    <span className="font-bold">{d.flatNumber || d.customerName}</span>
                    <span className="tabular-nums">
                      {d.action === 'absent'
                        ? 'Chhutti'
                        : `${formatQty(d.quantity)} ${trade.short}${d.isExtra ? ' (Extra)' : ''}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {addedCustomerNotice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-2xs animate-fade-in">
              <p className="text-xs font-extrabold text-emerald-900 mb-1">Flat Added to Route</p>
              <p className="text-sm text-emerald-900 font-semibold">
                <span className="font-mono font-black px-2 py-0.5 bg-white border border-emerald-200 rounded-lg mr-2">
                  {addedCustomerNotice.flatNumber}
                </span>
                {addedCustomerNotice.customerName}
              </p>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Searchable, Filterable Route Run Sheet */}
        <div className="lg:col-span-7 space-y-4">
          {/* Date + Search Controls */}
          <div className="surface-card rounded-3xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              {/* Date Navigator */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70 self-start">
                <button
                  type="button"
                  onClick={() => onSelectDate(shiftISODate(selectedDate, -1))}
                  className="p-1.5 rounded-lg hover:bg-white text-slate-600"
                  title="Previous day"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onSelectDate(today)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                    isToday ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => onSelectDate(yesterday)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                    isYesterday ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Yesterday
                </button>
                <label className="relative flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold text-slate-600 hover:bg-white cursor-pointer">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>{formatDayLabel(selectedDate)}</span>
                  <input
                    type="date"
                    value={selectedDate}
                    max={today}
                    onChange={(e) => {
                      if (e.target.value) onSelectDate(e.target.value);
                    }}
                    aria-label="Pick delivery date"
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                </label>
                <button
                  type="button"
                  disabled={selectedDate >= today}
                  onClick={() => onSelectDate(shiftISODate(selectedDate, 1))}
                  className="p-1.5 rounded-lg hover:bg-white text-slate-600 disabled:opacity-30"
                  title="Next day"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Search Input */}
              <div className="relative flex-1 sm:max-w-[230px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search flat or name..."
                  className="w-full pl-9 pr-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-0.5">
              {(
                [
                  { id: 'all', label: `All (${customers.length})` },
                  { id: 'remaining', label: `Remaining (${remainingCount})` },
                  { id: 'done', label: `Done (${completedCount})` },
                  { id: 'dues', label: `Dues (${duesCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRouteFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    routeFilter === tab.id
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Flat Delivery Cards */}
          <div className="space-y-3">
            {loadingCustomers ? (
              <div className="space-y-3" aria-label="Loading route flats">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="bg-white border border-slate-200/90 rounded-2xl p-4 animate-pulse space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-16 bg-slate-200 rounded-lg" />
                        <div className="h-4 w-28 bg-slate-100 rounded-lg" />
                      </div>
                      <div className="h-5 w-14 bg-slate-100 rounded-lg" />
                    </div>
                    <div className="flex gap-2 pt-2 border-t border-slate-100">
                      <div className="h-8 w-28 bg-slate-100 rounded-xl" />
                      <div className="h-8 w-16 bg-slate-100 rounded-xl" />
                      <div className="h-8 w-16 bg-slate-100 rounded-xl" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredCustomers.length === 0 ? (
              <div className="bg-white border border-slate-200/90 rounded-3xl p-10 text-center space-y-2">
                <p className="text-sm font-bold text-slate-800">
                  {customers.length === 0
                    ? 'No flats on this route yet'
                    : routeFilter === 'remaining'
                    ? `All flats are logged for ${dateHeading.toLowerCase()}!`
                    : 'No flats match your filter'}
                </p>
                <p className="text-xs text-slate-500">
                  {customers.length === 0
                    ? 'Tap "Add Flat" above or say "Add Flat 405 Sharma Ji".'
                    : 'Switch filter tabs or clear the search box to see all flats.'}
                </p>
              </div>
            ) : (
              filteredCustomers.map((c) => {
                const agg = dayAggregates.get(c.id) || null;
                const busy = quickBusyId === c.id;
                const regularQty = c.dailyQuantity > 0 ? c.dailyQuantity : trade.quickSteps[0];

                return (
                  <div
                    key={c.id}
                    className={`surface-card rounded-2xl p-4 transition-all space-y-3 ${
                      agg?.confirmationStatus === 'disputed'
                        ? '!border-rose-300 bg-rose-50/20'
                        : agg && !agg.isAbsent
                        ? '!border-emerald-200'
                        : ''
                    }`}
                  >
                    {/* Zone 1: Flat Identity + Single Status Badge + Prominent Balance */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black bg-slate-900 text-white px-2.5 py-0.5 rounded-lg font-mono">
                            {c.flatNumber}
                          </span>
                          <span className="text-sm font-extrabold text-slate-900 truncate">
                            {c.customerName}
                          </span>

                          {agg ? (
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-lg ${
                                agg.isAbsent
                                  ? 'bg-amber-100 text-amber-800'
                                  : agg.isExtra
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {agg.isAbsent
                                ? 'Chhutti'
                                : `✓ ${formatQty(agg.totalQty)} ${trade.short}${agg.isExtra ? ' Extra' : ''}`}
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500">
                              Remaining
                            </span>
                          )}

                          {agg?.confirmationStatus === 'disputed' && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800 inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Disputed
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500">
                          <span>
                            Regular:{' '}
                            <strong className="text-slate-700">
                              {c.dailyQuantity > 0 ? `${formatQty(c.dailyQuantity)} ${trade.short}/day` : 'On demand'}
                            </strong>
                          </span>
                          {c.phone && <span className="text-slate-400">• {c.phone}</span>}
                          {c.linkedHouseholdCode && (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-blue-700"
                              title="Linked to Household Sync Code"
                            >
                              • <Link2 className="w-3 h-3" /> {c.linkedHouseholdCode}
                              {agg?.confirmationStatus === 'pending' && (
                                <span className="font-sans text-amber-700">(Awaiting)</span>
                              )}
                              {agg?.confirmationStatus === 'confirmed' && (
                                <span className="font-sans text-emerald-700">(Verified ✓)</span>
                              )}
                            </span>
                          )}
                        </div>

                        {agg?.confirmationStatus === 'disputed' && agg.disputeNote && (
                          <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5 inline-block">
                            Household note: {agg.disputeNote}
                          </p>
                        )}
                      </div>

                      <div className="text-right flex-shrink-0">
                        <span className="text-[11px] text-slate-400 font-semibold block">Due</span>
                        <span
                          className={`text-base font-extrabold tabular-nums ${
                            c.pendingBalance > 0 ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        >
                          {c.pendingBalance > 0 ? `₹${c.pendingBalance.toFixed(0)}` : 'Settled'}
                        </span>
                      </div>
                    </div>

                    {/* Zone 2 & 3: Clean Delivery Action Controls + Utility Strip */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {/* Primary 1-Tap Regular Quantity Button when not yet logged */}
                        {!agg ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleQuickLog(c, regularQty, false, 'set')}
                            className="text-xs font-bold px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white flex items-center gap-1 shadow-2xs transition-all disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span>Deliver {formatQty(regularQty)} {trade.short}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleQuickLog(c, trade.quickSteps[0], false, 'add')}
                            className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 active:scale-95 transition-all disabled:opacity-50"
                          >
                            +{formatQty(trade.quickSteps[0])} {trade.short} Extra
                          </button>
                        )}

                        {trade.quickSteps.slice(0, 2).map((step) =>
                          !agg && step === regularQty ? null : (
                            <button
                              key={step}
                              type="button"
                              disabled={busy}
                              onClick={() => handleQuickLog(c, step, false, 'add')}
                              className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 active:scale-95 transition-all disabled:opacity-50"
                            >
                              +{formatQty(step)}{trade.short === 'L' ? 'L' : ` ${trade.short}`}
                            </button>
                          )
                        )}

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickLog(c, 0, true, 'set')}
                          className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-white hover:bg-amber-50 text-slate-600 hover:text-amber-800 border border-slate-200 hover:border-amber-200 active:scale-95 transition-all disabled:opacity-50"
                        >
                          Chhutti
                        </button>

                        {agg && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleClearDay(c.id, selectedDate)}
                            className="p-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 hover:border-rose-200 transition-colors disabled:opacity-50"
                            title={`Clear ${dateHeading}'s log for ${c.flatNumber}`}
                            aria-label={`Clear ${dateHeading} log`}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => openEditModal(c)}
                          className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 transition-colors"
                          title="Edit flat, phone & household link"
                          aria-label={`Edit ${c.flatNumber}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => setSelectedCalendarCustomerId(c.id)}
                          className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1 transition-all"
                          title="Monthly delivery calendar"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Calendar</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openCollectModal(c)}
                          className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center gap-1 transition-all"
                          title="Quick collect payment"
                        >
                          <Wallet className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Collect</span>
                        </button>

                        <a
                          href={getWhatsAppInvoiceLink(c)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 transition-all"
                          title={c.phone ? `Send WhatsApp bill to ${c.phone}` : 'Open WhatsApp contact picker with bill'}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Bill</span>
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Live Monthly Calendar Modal */}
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
          onClearDelivery={handleClearDay}
        />
      )}

      {/* Quick Collect Payment Modal */}
      {collectingCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !collectSaving) setCollectingCustomer(null);
          }}
        >
          <div className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-6 shadow-2xl border border-slate-200 text-slate-900 animate-modal-pop">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Collect Payment — {collectingCustomer.flatNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  {collectingCustomer.customerName} • Pending:{' '}
                  <strong className="text-emerald-700 tabular-nums">
                    ₹{collectingCustomer.pendingBalance.toFixed(0)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCollectingCustomer(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {collectError && (
              <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {collectError}
              </div>
            )}

            <form onSubmit={handleCollectSubmit} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Amount Received (₹)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  placeholder="Enter amount"
                  className="w-full text-lg font-extrabold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
                {collectingCustomer.pendingBalance > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => setCollectAmount(String(Math.round(collectingCustomer.pendingBalance)))}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold tabular-nums"
                    >
                      Full ₹{Math.round(collectingCustomer.pendingBalance)}
                    </button>
                    {collectingCustomer.pendingBalance >= 500 && (
                      <button
                        type="button"
                        onClick={() => setCollectAmount('500')}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                      >
                        ₹500
                      </button>
                    )}
                    {collectingCustomer.pendingBalance >= 1000 && (
                      <button
                        type="button"
                        onClick={() => setCollectAmount('1000')}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                      >
                        ₹1000
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Payment Method</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'upi', label: 'UPI' },
                      { id: 'cash', label: 'Cash' },
                      { id: 'bank', label: 'Bank' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCollectMethod(m.id)}
                      className={`py-2 rounded-xl font-bold border transition-all ${
                        collectMethod === m.id
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Note (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Paid via GPay"
                  value={collectNote}
                  onChange={(e) => setCollectNote(e.target.value)}
                  className="w-full font-medium text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={collectSaving}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-sm transition-all"
                >
                  {collectSaving ? 'Recording...' : 'Record Payment'}
                </button>
                <Link
                  href={`/vendor/invoices?customerId=${collectingCustomer.id}`}
                  className="px-3.5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl"
                >
                  UPI QR →
                </Link>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Customer Flat Modal */}
      {showAddCustomerModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddCustomerModal(false);
          }}
        >
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-200 text-slate-900 animate-modal-pop">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-slate-900">Add Flat to Route</h3>
              <button
                type="button"
                onClick={() => setShowAddCustomerModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {addError && (
              <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700">
                {addError}
              </div>
            )}

            <form onSubmit={handleAddCustomer} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Flat Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Flat 602"
                  value={newFlat}
                  onChange={(e) => setNewFlat(e.target.value)}
                  className="w-full font-semibold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Resident Name</label>
                <input
                  type="text"
                  placeholder="e.g. Agarwal Ji"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full font-semibold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Daily Qty ({trade.short})</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="w-full font-semibold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">WhatsApp Phone</label>
                  <input
                    type="tel"
                    placeholder="Optional"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full font-semibold text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Household Sync Code <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. SHARMA-402"
                  value={newSyncCode}
                  onChange={(e) => setNewSyncCode(e.target.value.toUpperCase())}
                  className="w-full font-mono font-bold uppercase text-slate-900 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-sm rounded-xl shadow-sm transition-all"
              >
                Add Flat
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Flat & Household Link Modal */}
      {editingCustomer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !editSaving) setEditingCustomer(null);
          }}
        >
          <div className="bg-white w-full max-w-sm rounded-3xl p-6 shadow-2xl border border-slate-200 text-slate-900 animate-modal-pop">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-slate-900">Edit {editingCustomer.flatNumber}</h3>
              <button
                type="button"
                onClick={() => setEditingCustomer(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditCustomer} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Flat Number</label>
                  <input
                    type="text"
                    required
                    value={editFlat}
                    onChange={(e) => setEditFlat(e.target.value)}
                    className="w-full font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Daily Qty ({trade.short})</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Resident Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">WhatsApp Phone</label>
                <input
                  type="tel"
                  placeholder="10-digit mobile"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full font-semibold text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Household Sync Code <span className="text-slate-400 font-normal">(For 2-sided confirmation)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. SHARMA-402 (leave empty to unlink)"
                  value={editSyncCode}
                  onChange={(e) => setEditSyncCode(e.target.value.toUpperCase())}
                  className="w-full font-mono font-bold uppercase text-slate-900 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={editSaving}
                className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-sm transition-all"
              >
                {editSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        </div>
      )}
      {showFloatingMic && (
        <button
          type="button"
          onClick={() => document.getElementById('vendor-voice-station')?.scrollIntoView({ behavior: 'smooth' })}
          className="lg:hidden fixed bottom-20 right-4 z-30 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-extrabold shadow-lg shadow-emerald-600/30 active:scale-95 transition-transform animate-slide-up print:hidden"
        >
          <Mic className="w-4 h-4" />
          <span>Voice Route</span>
        </button>
      )}
    </div>
  );
}
