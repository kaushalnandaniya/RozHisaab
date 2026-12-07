'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import MicButton from '@/components/MicButton';
import ConfirmDialog from '@/components/ConfirmDialog';
import HouseholdVendorCalendarModal from '@/components/HouseholdVendorCalendarModal';
import {
  Sparkles,
  Trash2,
  Clock,
  IndianRupee,
  Plus,
  Droplets,
  ChevronRight,
  ChevronLeft,
  Link2,
  AlertTriangle,
  CheckCircle2,
  Zap,
  Calendar,
  Pencil,
  CopyCheck,
  Mic
} from 'lucide-react';
import { formatDayLabel, shiftISODate, todayISO } from '@/lib/dates';
import { formatQty } from '@/lib/persona';

interface Entry {
  id: string;
  vendorId: string;
  entryDate: string;
  quantity: number;
  unit: string;
  action: string;
  amountCalculated: number;
  metadata?: string;
  loggedBy?: string;
  createdAt: string;
  vendor: {
    displayName: string;
    icon?: string;
    color?: string;
    category: string;
  };
}

interface Vendor {
  id: string;
  displayName: string;
  category: string;
  unit: string;
  unitRate: number;
  icon?: string;
  vendorPhone?: string | null;
  jarDepositBalance?: number;
}

export interface VendorConfirmationItem {
  id: string;
  deliveryDate: string;
  quantity: number;
  unit: string;
  action: string;
  rateApplied: number;
  amount: number;
  notes?: string | null;
  confirmationStatus: 'pending' | 'confirmed' | 'disputed' | string;
  disputeNote?: string | null;
  flatNumber: string;
  customerName: string;
  routeName: string;
  vendorBusinessName: string;
  vendorCategory: string;
}

export interface HouseholdQuickLogPayload {
  vendor: Vendor;
  quantity: number;
  action: 'received' | 'absent' | 'returned' | 'given' | 'skipped';
  emptyReturned?: number;
}

interface HouseholdDashboardProps {
  activeMember: string;
  householdName?: string;
  householdCode: string;
  entries: Entry[];
  vendors: Vendor[];
  confirmations?: VendorConfirmationItem[];
  confirmBusyId?: string | null;
  quickLogBusyId?: string | null;
  loadingEntries?: boolean;
  canRepeatYesterday?: boolean;
  repeatBusy?: boolean;
  totalToday: number;
  selectedDate: string;
  isProcessing: boolean;
  queryAnswer: { title: string; summary: string } | null;
  addedVendorNotice: any | null;
  onTranscript: (text: string, intentHint?: string) => void;
  onSelectDate: (isoDate: string) => void;
  onQuickLog?: (payload: HouseholdQuickLogPayload) => Promise<void>;
  onRepeatYesterday?: () => Promise<void>;
  onEditEntry?: (entry: Entry) => void;
  onDeleteEntry: (id: string) => void;
  onConfirmDecision?: (deliveryId: string, decision: 'confirm' | 'dispute', disputeNote?: string) => Promise<void>;
  onOpenManualModal: (preselectVendorId?: string) => void;
  onOpenOnboarding: () => void;
  onDataChanged?: () => Promise<void> | void;
}

export default function HouseholdDashboard({
  activeMember,
  householdName = 'Household',
  householdCode,
  entries,
  vendors,
  confirmations = [],
  confirmBusyId = null,
  quickLogBusyId = null,
  loadingEntries = false,
  canRepeatYesterday = false,
  repeatBusy = false,
  totalToday,
  selectedDate,
  isProcessing,
  queryAnswer,
  addedVendorNotice,
  onTranscript,
  onSelectDate,
  onQuickLog,
  onRepeatYesterday,
  onEditEntry,
  onDeleteEntry,
  onConfirmDecision,
  onOpenManualModal,
  onDataChanged,
}: HouseholdDashboardProps) {
  const [disputeTargetId, setDisputeTargetId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [entryToDelete, setEntryToDelete] = useState<Entry | null>(null);
  const [calendarVendor, setCalendarVendor] = useState<Vendor | null>(null);
  const [showFloatingMic, setShowFloatingMic] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowFloatingMic(window.scrollY > 360);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const today = todayISO();
  const yesterday = shiftISODate(today, -1);
  const isToday = selectedDate === today;
  const isYesterday = selectedDate === yesterday;
  const dateHeading = isToday ? 'Today' : isYesterday ? 'Yesterday' : formatDayLabel(selectedDate);

  const pendingConfirmations = confirmations.filter((c) => c.confirmationStatus === 'pending');
  const recentResolvedConfirmations = confirmations
    .filter((c) => c.confirmationStatus === 'confirmed' || c.confirmationStatus === 'disputed')
    .slice(0, 3);

  const voiceExamples = [
    { label: '🥛 Milk + 💧 Water', text: 'Aaj doodh dedh litre liya aur 2 water can aaye' },
    { label: '👔 Press (6 clothes)', text: 'Presswale ko 4 shirt aur 2 pant diye' },
    { label: '🧹 Maid Leave', text: 'Sunita didi aaj chhutti pe hain' },
    { label: '💧 Return 1 Empty Jar', text: '1 khali water jar wapas diya' },
    { label: '❓ Ask Monthly Total', text: 'Is mahine paani ka total kitna hua?' },
    { label: '↩️ Undo Last Entry', text: 'Arrey galat ho gaya, cancel karo' },
  ];

  const waterVendor = vendors.find((v) => v.category === 'water');
  const emptyJars = waterVendor?.jarDepositBalance ?? 0;

  // Build practical 1-tap presets for each household vendor
  const getQuickActionsForVendor = (v: Vendor): Array<{ label: string; payload: HouseholdQuickLogPayload; tone?: string }> => {
    switch (v.category) {
      case 'milk':
        return [
          { label: '+1 L', payload: { vendor: v, quantity: 1, action: 'received' } },
          { label: '+1.5 L', payload: { vendor: v, quantity: 1.5, action: 'received' } },
          { label: '+2 L', payload: { vendor: v, quantity: 2, action: 'received' } },
          { label: 'Skip', payload: { vendor: v, quantity: 0, action: 'skipped' }, tone: 'amber' },
        ];
      case 'water':
        return [
          { label: '+1 Can', payload: { vendor: v, quantity: 1, action: 'received' } },
          { label: '+2 Cans', payload: { vendor: v, quantity: 2, action: 'received' } },
          { label: '↩️ 1 Jar', payload: { vendor: v, quantity: 0, action: 'returned', emptyReturned: 1 }, tone: 'cyan' },
        ];
      case 'maid':
        return [
          { label: 'Present', payload: { vendor: v, quantity: 1, action: 'received' } },
          { label: 'Leave', payload: { vendor: v, quantity: 0, action: 'absent' }, tone: 'amber' },
        ];
      case 'laundry':
        return [
          { label: '+2 pcs', payload: { vendor: v, quantity: 2, action: 'given' } },
          { label: '+5 pcs', payload: { vendor: v, quantity: 5, action: 'given' } },
        ];
      case 'tiffin':
        return [
          { label: '+1 Meal', payload: { vendor: v, quantity: 1, action: 'received' } },
          { label: '+2 Meals', payload: { vendor: v, quantity: 2, action: 'received' } },
          { label: 'Skip', payload: { vendor: v, quantity: 0, action: 'skipped' }, tone: 'amber' },
        ];
      default:
        return [
          { label: `+1 ${v.unit}`, payload: { vendor: v, quantity: 1, action: 'received' } },
        ];
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Clean Summary & Date Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Namaste, {activeMember}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Track daily doorstep deliveries by voice or 1 tap.
          </p>
        </div>

        {/* Clean Date Switcher with Prev/Next & Custom Date */}
        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-2xl p-1.5 shadow-2xs self-start sm:self-auto">
          <button
            type="button"
            onClick={() => onSelectDate(shiftISODate(selectedDate, -1))}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600 transition-colors"
            title="Previous day"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onSelectDate(today)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              isToday ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Today
          </button>

          <button
            type="button"
            onClick={() => onSelectDate(yesterday)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
              isYesterday ? 'bg-blue-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Yesterday
          </button>

          <label className="relative flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden sm:inline">{formatDayLabel(selectedDate)}</span>
            <input
              type="date"
              value={selectedDate}
              max={today}
              onChange={(e) => {
                if (e.target.value) onSelectDate(e.target.value);
              }}
              aria-label="Pick date"
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>

          <button
            type="button"
            disabled={selectedDate >= today}
            onClick={() => onSelectDate(shiftISODate(selectedDate, 1))}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600 disabled:opacity-30 transition-colors"
            title="Next day"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 3 Clear, Actionable Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Link
          href="/household/ledger"
          className="surface-card hover:border-blue-300 rounded-2xl p-4 transition-all group flex items-center justify-between"
        >
          <div>
            <span className="text-xs font-semibold text-slate-500 block">{dateHeading}&apos;s Spend</span>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums flex items-center mt-0.5">
              <IndianRupee className="w-5 h-5 stroke-[2.5] text-blue-600" />
              <span>{totalToday.toFixed(0)}</span>
            </div>
            <span className="text-[11px] font-medium text-slate-400 mt-0.5 block">
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'} logged
            </span>
          </div>
          <span className="text-xs font-bold text-blue-600 group-hover:translate-x-0.5 transition-transform flex items-center gap-0.5">
            Ledger <ChevronRight className="w-4 h-4" />
          </span>
        </Link>

        <div className="surface-card rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-semibold text-slate-500 block">Empty Water Jars</span>
            <div className="text-2xl font-extrabold text-cyan-700 tabular-nums flex items-center gap-1.5 mt-0.5">
              <Droplets className="w-5 h-5 text-cyan-600" />
              <span>{emptyJars}</span>
            </div>
            <span className="text-[11px] font-medium text-slate-400 mt-0.5 block">At home right now</span>
          </div>

          {waterVendor && emptyJars > 0 && onQuickLog && (
            <button
              type="button"
              disabled={quickLogBusyId === waterVendor.id}
              onClick={() =>
                onQuickLog({
                  vendor: waterVendor,
                  quantity: 0,
                  action: 'returned',
                  emptyReturned: 1,
                })
              }
              className="text-xs font-bold px-3 py-2 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 active:scale-95 transition-all disabled:opacity-50"
            >
              -1 Returned
            </button>
          )}
        </div>

        <Link
          href="/household/settle"
          className="bg-gradient-to-br from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-2xl p-4 shadow-md shadow-blue-600/20 transition-all group flex items-center justify-between"
        >
          <div>
            <span className="text-xs font-semibold text-blue-100 block">Monthly Settlement</span>
            <span className="text-base font-extrabold block mt-1">Pay &amp; Share Bills</span>
            <span className="text-[11px] text-blue-100 mt-0.5 block">WhatsApp cards &amp; UPI QR</span>
          </div>
          <ChevronRight className="w-5 h-5 text-blue-100 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Voice Station + 1-Tap Quick Log */}
        <div id="household-voice-station" className="lg:col-span-5 space-y-5 lg:sticky lg:top-20 scroll-mt-20">
          {/* Voice & Typed Command Card */}
          <div className="surface-card rounded-3xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">Voice &amp; Smart Input</h2>
                <p className="text-xs text-slate-500">Speak or type in Hindi, Gujarati, Marathi or English</p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                {dateHeading}
              </span>
            </div>

            <MicButton
              onTranscriptComplete={onTranscript}
              isProcessing={isProcessing}
              variant="household"
              examples={voiceExamples}
            />
          </div>

          {/* Spoken Q&A Answer Card */}
          {queryAnswer && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 shadow-2xs animate-fade-in">
              <div className="flex items-center gap-2 text-amber-900 font-extrabold text-xs mb-1">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>{queryAnswer.title}</span>
              </div>
              <p className="text-sm text-amber-950 font-medium leading-relaxed">{queryAnswer.summary}</p>
            </div>
          )}

          {/* New Vendor Added Notice */}
          {addedVendorNotice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-2xs animate-fade-in">
              <p className="text-xs font-extrabold text-emerald-900 mb-0.5">New Vendor Added</p>
              <p className="text-sm text-emerald-800">
                <strong>{addedVendorNotice.displayName}</strong> — ₹{addedVendorNotice.unitRate}/{addedVendorNotice.unit}
              </p>
            </div>
          )}

          {/* 1-Tap Quick Doorstep Actions */}
          {vendors.length > 0 && onQuickLog && (
            <div className="surface-card rounded-3xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="w-4 h-4 text-blue-600" />
                  <h2 className="text-sm font-extrabold text-slate-900">1-Tap Quick Log</h2>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenManualModal()}
                  className="text-xs font-bold text-blue-600 hover:text-blue-800"
                >
                  + Custom
                </button>
              </div>

              <div className="space-y-2.5">
                {vendors.map((v) => {
                  const actions = getQuickActionsForVendor(v);
                  const busy = quickLogBusyId === v.id;
                  return (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-50/80 border border-slate-100"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenManualModal(v.id)}
                        className="flex items-center gap-2 min-w-0 text-left group"
                      >
                        <span className="text-xl leading-none">{v.icon || '📦'}</span>
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-slate-900 group-hover:text-blue-700 block truncate max-w-[130px]">
                            {v.displayName.split('(')[0].trim()}
                          </span>
                          <span className="text-[11px] text-slate-400">₹{v.unitRate}/{v.unit}</span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {actions.map((act, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={busy}
                            onClick={() => onQuickLog(act.payload)}
                            className={`text-xs font-bold px-2.5 py-1.5 rounded-xl border active:scale-95 transition-all disabled:opacity-40 ${
                              act.tone === 'amber'
                                ? 'bg-white hover:bg-amber-50 border-slate-200 hover:border-amber-300 text-amber-700'
                                : act.tone === 'cyan'
                                ? 'bg-white hover:bg-cyan-50 border-slate-200 hover:border-cyan-300 text-cyan-700'
                                : 'bg-white hover:bg-blue-600 hover:text-white border-slate-200 hover:border-blue-600 text-slate-800'
                            }`}
                          >
                            {act.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setCalendarVendor(v)}
                          className="p-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 transition-colors"
                          title={`Monthly visit calendar for ${v.displayName}`}
                          aria-label={`Visit calendar for ${v.displayName}`}
                        >
                          <Calendar className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Confirmations Inbox + Daily Log Feed */}
        <div className="lg:col-span-7 space-y-5">
          {/* 2-Sided Linked Vendor Delivery Confirmations Inbox */}
          {(pendingConfirmations.length > 0 || recentResolvedConfirmations.length > 0) && (
            <div className="bg-white border border-amber-200 rounded-3xl p-5 shadow-2xs space-y-3.5">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-amber-600" />
                  <h3 className="text-sm font-extrabold text-slate-900">Vendor Delivery Confirmations</h3>
                  {pendingConfirmations.length > 0 && (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {pendingConfirmations.length} Pending
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-mono font-semibold text-slate-400">{householdCode}</span>
              </div>

              {pendingConfirmations.length > 0 && (
                <div className="space-y-2.5">
                  {pendingConfirmations.map((c) => {
                    const busy = confirmBusyId === c.id;
                    const isDisputing = disputeTargetId === c.id;
                    return (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2.5"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-slate-900">{c.vendorBusinessName}</span>
                              <span className="text-[11px] font-mono font-bold bg-white border border-amber-200 text-amber-900 px-2 py-0.5 rounded-lg">
                                {c.flatNumber}
                              </span>
                              <span className="text-xs text-slate-500">{formatDayLabel(c.deliveryDate)}</span>
                            </div>
                            <p className="text-xs font-semibold text-slate-700 mt-1 tabular-nums">
                              {c.action === 'absent'
                                ? 'Marked Chhutti (No delivery)'
                                : `${formatQty(c.quantity)} ${c.unit} • ₹${c.amount.toFixed(0)} (@ ₹${c.rateApplied}/${c.unit})`}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onConfirmDecision?.(c.id, 'confirm')}
                              className="text-xs font-bold px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white flex items-center gap-1.5 transition-all disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Confirm</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setDisputeTargetId(isDisputing ? null : c.id);
                                setDisputeReason('');
                              }}
                              className="text-xs font-bold px-3 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1 transition-all disabled:opacity-50"
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>Dispute</span>
                            </button>
                          </div>
                        </div>

                        {isDisputing && (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              await onConfirmDecision?.(
                                c.id,
                                'dispute',
                                disputeReason.trim() || 'Quantity mismatch reported by household'
                              );
                              setDisputeTargetId(null);
                              setDisputeReason('');
                            }}
                            className="flex gap-2 pt-1"
                          >
                            <input
                              type="text"
                              placeholder="What was wrong? (e.g. Only 1L received)"
                              value={disputeReason}
                              onChange={(e) => setDisputeReason(e.target.value)}
                              className="flex-1 bg-white border border-rose-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-400"
                            />
                            <button
                              type="submit"
                              disabled={busy}
                              className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl"
                            >
                              Send
                            </button>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {recentResolvedConfirmations.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {recentResolvedConfirmations.map((c) => (
                    <span
                      key={c.id}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-xl border ${
                        c.confirmationStatus === 'confirmed'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {c.confirmationStatus === 'confirmed' ? '✓' : '⚠'} {c.vendorBusinessName} ({formatDayLabel(c.deliveryDate)}):{' '}
                      {c.action === 'absent' ? 'Chhutti' : `${formatQty(c.quantity)} ${c.unit}`}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Daily Entries Feed */}
          <div className="surface-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  {dateHeading}&apos;s Deliveries
                </h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  {entries.length}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {entries.length === 0 && canRepeatYesterday && onRepeatYesterday && (
                  <button
                    type="button"
                    disabled={repeatBusy}
                    onClick={() => onRepeatYesterday()}
                    className="text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition-all disabled:opacity-50"
                  >
                    <CopyCheck className="w-3.5 h-3.5" />
                    <span>{repeatBusy ? 'Copying...' : 'Repeat Previous Day'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenManualModal()}
                  className="text-xs font-bold text-blue-700 hover:text-white bg-blue-50 hover:bg-blue-600 border border-blue-200 hover:border-blue-600 px-3 py-1.5 rounded-xl flex items-center gap-1 transition-all"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Entry</span>
                </button>
              </div>
            </div>

            {loadingEntries ? (
              <div className="space-y-3 py-2" aria-label="Loading entries">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="flex items-center justify-between gap-3 py-2 animate-pulse">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="w-11 h-11 rounded-2xl bg-slate-100" />
                      <div className="space-y-2 flex-1 max-w-[200px]">
                        <div className="h-3.5 bg-slate-100 rounded-lg w-3/4" />
                        <div className="h-3 bg-slate-100 rounded-lg w-1/2" />
                      </div>
                    </div>
                    <div className="h-4 w-12 bg-slate-100 rounded-lg" />
                  </div>
                ))}
              </div>
            ) : entries.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-3">
                <div className="text-3xl">🥛 💧 👔</div>
                <p className="text-sm font-bold text-slate-800">No deliveries logged for {dateHeading.toLowerCase()}</p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  Tap a quick button on the left, speak or type a sentence, or repeat yesterday&apos;s usual deliveries in 1 tap.
                </p>
                {canRepeatYesterday && onRepeatYesterday && (
                  <button
                    type="button"
                    disabled={repeatBusy}
                    onClick={() => onRepeatYesterday()}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all active:scale-95 disabled:opacity-50"
                  >
                    <CopyCheck className="w-4 h-4" />
                    <span>{repeatBusy ? 'Copying...' : 'Repeat Previous Day\'s Deliveries'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {entries.map((entry) => {
                  let emptyReturned = 0;
                  let entryNote = '';
                  if (entry.metadata) {
                    try {
                      const parsed = JSON.parse(entry.metadata);
                      emptyReturned = Number(parsed.emptyReturned) || 0;
                      entryNote = typeof parsed.notes === 'string' ? parsed.notes : '';
                    } catch {
                      emptyReturned = 0;
                    }
                  }
                  const detailText =
                    entry.action === 'advance'
                      ? `₹${entry.amountCalculated.toFixed(0)} cash advance`
                      : entry.action === 'returned'
                      ? `${emptyReturned || entry.quantity} empty jar returned`
                      : entry.action === 'absent'
                      ? 'Leave (Chhutti)'
                      : entry.action === 'skipped'
                      ? 'Skipped'
                      : `${formatQty(entry.quantity)} ${entry.unit}${emptyReturned > 0 ? ` • ${emptyReturned} empty returned` : ''}`;

                  return (
                    <div
                      key={entry.id}
                      className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3 group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-2xl w-11 h-11 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center flex-shrink-0">
                          {entry.vendor.icon || '📦'}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {entry.vendor.displayName}
                            </span>
                            {entry.loggedBy && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                {entry.loggedBy}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500 flex-wrap">
                            <span className="font-semibold text-slate-700">{detailText}</span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <Clock className="w-3 h-3" />
                              {new Date(entry.createdAt).toLocaleTimeString('en-IN', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          {entryNote && (
                            <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-sm">
                              {entryNote}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {entry.action === 'advance' ? (
                          <span className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg tabular-nums mr-1">
                            -₹{entry.amountCalculated.toFixed(0)}
                          </span>
                        ) : (
                          <span className="text-sm font-extrabold text-slate-900 tabular-nums mr-1">
                            ₹{entry.amountCalculated.toFixed(0)}
                          </span>
                        )}
                        {onEditEntry && (
                          <button
                            type="button"
                            onClick={() => onEditEntry(entry)}
                            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-colors"
                            title="Edit entry"
                            aria-label="Edit entry"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEntryToDelete(entry)}
                          className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                          title="Delete entry"
                          aria-label="Delete entry"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={Boolean(entryToDelete)}
        title="Delete This Entry?"
        description={
          entryToDelete
            ? `Remove ${entryToDelete.vendor.displayName} (${formatDayLabel(entryToDelete.entryDate)}) from your doorstep ledger.`
            : ''
        }
        summaryLeft={
          entryToDelete
            ? entryToDelete.action === 'absent'
              ? 'Leave (Chhutti)'
              : entryToDelete.action === 'skipped'
              ? 'Skipped'
              : entryToDelete.action === 'advance'
              ? 'Cash Advance'
              : `${formatQty(entryToDelete.quantity)} ${entryToDelete.unit}`
            : ''
        }
        summaryRight={entryToDelete ? `₹${entryToDelete.amountCalculated.toFixed(0)}` : ''}
        confirmLabel="Delete Entry"
        onCancel={() => setEntryToDelete(null)}
        onConfirm={() => {
          if (!entryToDelete) return;
          const id = entryToDelete.id;
          setEntryToDelete(null);
          onDeleteEntry(id);
        }}
      />

      {calendarVendor && (
        <HouseholdVendorCalendarModal
          vendor={calendarVendor}
          householdName={householdName}
          activeMemberName={activeMember}
          initialMonth={selectedDate.slice(0, 7)}
          isOpen={Boolean(calendarVendor)}
          onClose={() => setCalendarVendor(null)}
          onDataChanged={onDataChanged}
        />
      )}

      {showFloatingMic && (
        <button
          type="button"
          onClick={() => document.getElementById('household-voice-station')?.scrollIntoView({ behavior: 'smooth' })}
          className="lg:hidden fixed bottom-20 right-4 z-30 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-extrabold shadow-lg shadow-blue-600/30 active:scale-95 transition-transform animate-slide-up print:hidden"
        >
          <Mic className="w-4 h-4" />
          <span>Voice Log</span>
        </button>
      )}
    </div>
  );
}
